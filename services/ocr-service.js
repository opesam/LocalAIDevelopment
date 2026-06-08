/**
 * OCR Service — Uses real Windows.Media.Ocr WinRT API
 * Calls the Windows AI OCR engine via a PowerShell bridge script.
 * Falls back to Tesseract.js if Windows OCR is unavailable.
 * 
 * This demonstrates the actual Windows AI API running on-device.
 */

const { execFile } = require('child_process');
const path = require('path');
const fs = require('fs');
const os = require('os');

class OcrService {
  constructor() {
    this.isInitialized = false;
    this.engineType = null;
    this.tesseractWorker = null;
    // Resolve bridge script path for dev, asar-unpacked, and extraResources
    this.bridgeScript = this._resolveBridgePath();
  }

  _resolveBridgePath() {
    const candidates = [];
    
    // In packaged app: check extraResources first (most reliable)
    if (process.resourcesPath) {
      candidates.push(path.join(process.resourcesPath, 'services', 'windows-ocr-bridge.ps1'));
    }
    
    // Asar unpacked (replace app.asar with app.asar.unpacked in __dirname)
    if (__dirname.includes('app.asar')) {
      candidates.push(path.join(__dirname.replace('app.asar', 'app.asar.unpacked'), 'windows-ocr-bridge.ps1'));
    }
    
    // Dev mode (plain filesystem)
    candidates.push(path.join(__dirname, 'windows-ocr-bridge.ps1'));

    for (const p of candidates) {
      try {
        // Use statSync to avoid asar virtual filesystem issues
        const stat = fs.statSync(p);
        if (stat.isFile()) return p;
      } catch (e) { /* not found, try next */ }
    }
    
    // Last resort: dev path
    return path.join(__dirname, 'windows-ocr-bridge.ps1');
  }

  async initialize() {
    if (this.isInitialized) {
      return { status: 'ready', engine: this.engineType };
    }

    // Try Windows OCR first
    if (process.platform === 'win32') {
      const windowsAvailable = await this._testWindowsOcr();
      if (windowsAvailable) {
        this.engineType = 'Windows.Media.Ocr (WinRT on-device)';
        this.isInitialized = true;
        return { status: 'ready', engine: this.engineType, api: 'Windows AI' };
      }
    }

    // Fallback to Tesseract.js
    try {
      const { createWorker } = require('tesseract.js');
      this.tesseractWorker = await createWorker('eng', 1, { logger: () => {} });
      this.engineType = 'Tesseract.js (on-device fallback)';
      this.isInitialized = true;
      return { status: 'ready', engine: this.engineType, api: 'Tesseract.js' };
    } catch (err) {
      throw new Error(`No OCR engine available: ${err.message}`);
    }
  }

  async processImage(imageData) {
    if (!this.isInitialized) {
      await this.initialize();
    }

    // Save base64 image to temp file (Windows OCR needs a file path)
    const tempDir = os.tmpdir();
    const ext = imageData.mimeType ? imageData.mimeType.split('/')[1] || 'png' : 'png';
    const tempPath = path.join(tempDir, `ocr-input-${Date.now()}.${ext}`);
    fs.writeFileSync(tempPath, Buffer.from(imageData.data, 'base64'));

    try {
      let ocrText, confidence, wordCount, engineUsed;

      if (this.engineType.startsWith('Windows')) {
        // Use real Windows.Media.Ocr API
        const result = await this._runWindowsOcr(tempPath);
        ocrText = this._postProcessOcr(result.text);
        confidence = result.confidence;
        wordCount = result.wordCount;
        engineUsed = `Windows.Media.Ocr (${result.language})`;
      } else {
        // Fallback: Tesseract.js
        const { data } = await this.tesseractWorker.recognize(tempPath);
        ocrText = this._postProcessOcr(data.text);
        confidence = data.confidence / 100;
        wordCount = data.words ? data.words.length : 0;
        engineUsed = 'Tesseract.js';
      }

      // Parse the raw OCR text into structured fields
      const structured = this._parseOcrText(ocrText);

      return {
        confidence,
        timestamp: new Date().toISOString(),
        engine: engineUsed,
        rawText: ocrText,
        words: wordCount,
        results: structured
      };
    } finally {
      // Clean up temp file
      try { fs.unlinkSync(tempPath); } catch (e) {}
    }
  }

  async processLabelData(labelData) {
    // For sample labels (already structured JSON), pass through directly
    if (!this.isInitialized) {
      await this.initialize();
    }

    return {
      confidence: 0.99,
      timestamp: new Date().toISOString(),
      engine: 'Structured data (sample label)',
      rawText: this._buildRawText(labelData),
      words: 0,
      results: {
        equipmentId: labelData.equipmentId,
        manufacturer: labelData.manufacturer,
        model: labelData.model,
        serialNumber: labelData.serialNumber,
        installDate: labelData.installDate,
        location: labelData.location,
        specifications: labelData.specifications,
        warnings: labelData.warnings || []
      }
    };
  }

  /**
   * Test if Windows OCR is available on this system
   */
  _testWindowsOcr() {
    return new Promise((resolve) => {
      const testCmd = `Add-Type -AssemblyName System.Runtime.WindowsRuntime; [Windows.Media.Ocr.OcrEngine,Windows.Foundation,ContentType=WindowsRuntime] | Out-Null; $e = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages(); if($e){ Write-Output 'OK' } else { Write-Output 'FAIL' }`;

      execFile('powershell', ['-NoProfile', '-NonInteractive', '-Command', testCmd], { timeout: 10000 }, (err, stdout) => {
        if (err) { resolve(false); return; }
        resolve(stdout.trim() === 'OK');
      });
    });
  }

  /**
   * Run Windows.Media.Ocr via the PowerShell bridge script
   */
  _runWindowsOcr(imagePath) {
    return new Promise((resolve, reject) => {
      execFile('powershell', [
        '-NoProfile',
        '-NonInteractive',
        '-ExecutionPolicy', 'Bypass',
        '-File', this.bridgeScript,
        '-ImagePath', imagePath
      ], { timeout: 30000 }, (err, stdout, stderr) => {
        if (err) {
          reject(new Error(`Windows OCR failed: ${err.message}\n${stderr}`));
          return;
        }

        try {
          const result = JSON.parse(stdout.trim());
          if (result.success) {
            resolve(result);
          } else {
            reject(new Error(result.error || 'Unknown Windows OCR error'));
          }
        } catch (e) {
          reject(new Error(`Failed to parse OCR result: ${e.message}\nRaw: ${stdout.slice(0, 200)}`));
        }
      });
    });
  }

  /**
   * Post-process OCR text to fix common misreads
   */
  _postProcessOcr(text) {
    if (!text) return text;
    
    let cleaned = text;
    
    // Fix common character substitutions
    cleaned = cleaned.replace(/\uFFFD/g, '0');  // � → 0
    cleaned = cleaned.replace(/\u00DF/g, '0');  // ß → 0 (in numeric context)
    
    // Fix common OCR misreads in structured labels
    cleaned = cleaned.replace(/Equipment\s+10:/gi, 'Equipment ID:');
    cleaned = cleaned.replace(/Device\s+10:/gi, 'Device ID:');
    cleaned = cleaned.replace(/Asset\s+10:/gi, 'Asset ID:');
    
    // Fix "0S2" → "OS2" (fiber type)
    cleaned = cleaned.replace(/\b0S2\b/g, 'OS2');
    
    // Fix "e." that should be "0." in numeric values (like "0.3 dB")
    cleaned = cleaned.replace(/(\s)e\.(\d)/g, '$10.$2');
    
    // Fix number/letter swaps in serial patterns (e.g., O→0 in digit sequences)
    cleaned = cleaned.replace(/([A-Z]{2,4}-\d{4}-[A-Z]{2,4}-)(\d*)[oO](\d*)/g, '$1$20$3');
    
    // Clean stray control characters
    cleaned = cleaned.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '');
    
    return cleaned;
  }

  /**
   * Parse raw OCR text into structured telecom equipment fields.
   * Best-effort — returns what it can find, marks rest as "Not detected"
   */
  _parseOcrText(rawText) {
    if (!rawText || rawText.trim().length === 0) {
      return {
        equipmentId: 'No text detected',
        manufacturer: 'No text detected',
        model: 'No text detected',
        serialNumber: 'No text detected',
        installDate: 'No text detected',
        location: 'No text detected',
        specifications: {},
        warnings: [],
        _rawLines: [],
        _detectedFieldCount: 0
      };
    }

    const lines = rawText.split('\n').map(l => l.trim()).filter(l => l.length > 0);

    const result = {
      equipmentId: this._extractField(rawText, [
        /(?:equipment\s*(?:id|10|1d)|asset\s*(?:tag|id)|device\s*(?:id|10)|id)\s*[:=]\s*(.+)/i,
        /([A-Z]{2,5}-[A-Z0-9]+-[0-9]+)/
      ]) || 'Not detected',
      manufacturer: this._extractField(rawText, [
        /(?:manufacturer|mfg|brand|made\s*by|vendor)\s*[:=]\s*(.+)/i
      ]) || this._guessManufacturer(rawText) || 'Not detected',
      model: this._extractField(rawText, [
        /(?:model|part\s*(?:no|number|#)|product)\s*[:=]\s*(.+)/i,
        /(?:model)\s+([A-Z0-9][\w\-\.]+)/i
      ]) || 'Not detected',
      serialNumber: this._extractFieldMultiline(lines, [
        /(?:serial\s*(?:no|number|#)?|s\/n|sn)\s*[:=]\s*(.*)/i
      ]) || this._extractField(rawText, [
        /([A-Z]{2,4}-\d{4}-[A-Z]{2,4}-\d+)/
      ]) || 'Not detected',
      installDate: this._extractFieldMultiline(lines, [
        /(?:install(?:ed)?(?:\s*date)?)\s*[:=]\s*(.*)/i
      ]) || this._extractField(rawText, [
        /(\d{4}[-\/]\d{2}[-\/]\d{2})/
      ]) || 'Not detected',
      location: this._extractField(rawText, [
        /(?:location|loc|site|rack|cabinet|room)\s*[:=]\s*(.+)/i
      ]) || 'Not detected',
      specifications: this._extractSpecs(rawText),
      warnings: this._extractWarnings(rawText),
      _rawLines: lines,
      _detectedFieldCount: 0
    };

    result._detectedFieldCount = Object.entries(result)
      .filter(([k, v]) => typeof v === 'string' && v !== 'Not detected' && !k.startsWith('_')).length;

    return result;
  }

  _extractField(text, patterns) {
    for (const pattern of patterns) {
      const match = text.match(pattern);
      if (match && match[1]) {
        const value = match[1].trim();
        // If the captured value is empty or just another label, check next line
        if (value.length > 1 && !/^[a-z]+\s*:/i.test(value)) {
          return value.substring(0, 100);
        }
      }
    }
    return null;
  }

  /**
   * Extract field by looking for label on one line, value on same or next line
   */
  _extractFieldMultiline(lines, labelPatterns) {
    for (let i = 0; i < lines.length; i++) {
      for (const pattern of labelPatterns) {
        const match = lines[i].match(pattern);
        if (match) {
          // Check if value is on same line
          const sameLineVal = match[1] ? match[1].trim() : '';
          if (sameLineVal.length > 1 && !/^\w+\s*:/i.test(sameLineVal)) {
            return sameLineVal.substring(0, 100);
          }
          // Check next line for value (only if it doesn't look like another label)
          if (i + 1 < lines.length) {
            const nextLine = lines[i + 1].trim();
            if (nextLine.length > 0 && !/^[A-Za-z][\w\s]*:/i.test(nextLine)) {
              return nextLine.substring(0, 100);
            }
          }
        }
      }
    }
    return null;
  }

  _guessManufacturer(text) {
    const brands = [
      'Cisco', 'Corning', 'Juniper', 'Nokia', 'Ericsson', 'Huawei',
      'CommScope', 'APC', 'Schneider', 'Eaton', 'Vertiv', 'Panduit',
      'TE Connectivity', 'Arista', 'Calix', 'ADTRAN', 'Ciena', 'Infinera',
      'Fujitsu', 'NEC', 'ZTE', 'Samsung', 'Motorola', 'Ubiquiti', 'MikroTik',
      'Dell', 'HP', 'Hewlett', 'Intel', 'AMD', 'Broadcom', 'Qualcomm'
    ];
    const upper = text.toUpperCase();
    for (const brand of brands) {
      if (upper.includes(brand.toUpperCase())) return brand;
    }
    return null;
  }

  _extractSpecs(text) {
    const specs = {};
    const patterns = [
      { key: 'voltage', pattern: /(\d+\s*V(?:\s*[AD]C)?)/i },
      { key: 'power', pattern: /(\d+\s*(?:W|VA|kVA))/i },
      { key: 'frequency', pattern: /(\d+(?:\.\d+)?\s*(?:MHz|GHz|Hz))/i },
      { key: 'temperature', pattern: /([\-\d]+\s*°?[CF]\s*(?:to|[-–])\s*[\-\d]+\s*°?[CF])/i },
      { key: 'ipAddress', pattern: /(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})/i },
      { key: 'macAddress', pattern: /([0-9A-Fa-f]{2}(?::[0-9A-Fa-f]{2}){5})/i },
      { key: 'firmware', pattern: /(?:firmware|fw|version|ver|ios)\s*[:=]?\s*([\d\.]+\w*)/i },
      { key: 'wavelength', pattern: /(\d{3,4}\s*nm)/i },
      { key: 'ports', pattern: /(\d+)\s*(?:port|ports)/i },
    ];
    for (const { key, pattern } of patterns) {
      const match = text.match(pattern);
      if (match) specs[key] = match[1] || match[0];
    }
    return specs;
  }

  _extractWarnings(text) {
    const warnings = [];
    const patterns = [
      /(?:WARNING|CAUTION|DANGER|HAZARD)\s*[:!]?\s*(.{10,80})/gi,
      /(LASER\s+RADIATION.{0,60})/gi,
      /(HIGH\s+VOLTAGE.{0,60})/gi
    ];
    for (const pattern of patterns) {
      let match;
      while ((match = pattern.exec(text)) !== null) {
        warnings.push((match[1] || match[0]).trim());
      }
    }
    return warnings;
  }

  _buildRawText(data) {
    return [
      `Equipment ID: ${data.equipmentId}`,
      `Manufacturer: ${data.manufacturer}`,
      `Model: ${data.model}`,
      `S/N: ${data.serialNumber}`,
      `Install Date: ${data.installDate}`,
      `Location: ${data.location}`,
      ...Object.entries(data.specifications || {}).map(([k, v]) => `${k}: ${v}`)
    ].join('\n');
  }

  async destroy() {
    if (this.tesseractWorker) {
      await this.tesseractWorker.terminate();
    }
  }
}

module.exports = OcrService;
