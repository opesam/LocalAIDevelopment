/**
 * Foundry Local Service — Real on-device LLM inference
 * Uses Microsoft Foundry Local's OpenAI-compatible API.
 * Dynamically analyzes OCR output and generates diagnoses.
 * Zero cloud dependency — all inference runs locally via DirectML/CPU.
 */

const http = require('http');
const https = require('https');

class FoundryLocal {
  constructor() {
    this.baseUrl = null; // Dynamically discovered
    this.model = null;   // Dynamically resolved — prefer NPU
    this.isReady = false;
    this.serviceInfo = null;
  }

  async initialize() {
    // Step 1: Dynamically discover Foundry Local service URL
    this.baseUrl = await this._discoverServiceUrl();

    // Step 2: Query available models and prefer NPU
    try {
      const modelsResponse = await this._get('/v1/models');
      const models = modelsResponse.data || [];

      if (!models.length) {
        throw new Error('No models loaded in Foundry Local');
      }

      // Model selection priority:
      // 1. NPU model with tool calling (best: fast + structured output)
      // 2. Any NPU model (fast inference)
      // 3. CPU model with tool calling
      // 4. Any available model
      const npuWithTools = models.find(m => m.id.includes('npu') && m.toolCalling);
      const npuAny = models.find(m => m.id.includes('npu'));
      const cpuWithTools = models.find(m => m.toolCalling && !m.id.includes('reasoning'));
      const anyModel = models[0];

      const preferred = npuWithTools || npuAny || cpuWithTools || anyModel;
      this.model = preferred.id;
      this.isReady = true;

      const runtime = preferred.id.includes('npu') ? 'NPU (QNN)' : 'CPU';

      return {
        status: 'ready',
        endpoint: this.baseUrl,
        model: this.model,
        runtime: `Foundry Local — ${runtime}`,
        accelerator: runtime,
        capabilities: ['fault-diagnosis', 'fix-recommendation', 'work-order-generation']
      };
    } catch (err) {
      throw new Error(`Foundry Local not available: ${err.message}. Ensure 'foundry service start' has been run.`);
    }
  }

  /**
   * Dynamically discover the Foundry Local service URL.
   * Runs `foundry service status` and parses the URL from output.
   * Falls back to scanning common ports if CLI unavailable.
   */
  async _discoverServiceUrl() {
    // Method 1: Parse from `foundry service status` CLI output
    try {
      const url = await this._getUrlFromCli();
      if (url) {
        // Validate it responds
        await this._getWithBase(url, '/v1/models');
        return url;
      }
    } catch (e) {
      // CLI method failed, try scanning
    }

    // Method 2: Scan common Foundry Local ports
    const candidates = [
      'http://127.0.0.1:58314',
      'http://127.0.0.1:5272',
      'http://127.0.0.1:8080',
      'http://localhost:58314',
      'http://localhost:5272'
    ];

    for (const candidate of candidates) {
      try {
        await this._getWithBase(candidate, '/v1/models');
        return candidate;
      } catch (e) {
        continue;
      }
    }

    throw new Error('Could not discover Foundry Local service. Is it running?');
  }

  _getUrlFromCli() {
    const { execFileSync } = require('child_process');
    return new Promise((resolve) => {
      try {
        const output = execFileSync('foundry', ['service', 'status'], {
          timeout: 5000,
          encoding: 'utf8',
          stdio: ['pipe', 'pipe', 'pipe']
        });
        // Parse URL from output like "running on http://127.0.0.1:58314/..."
        const match = output.match(/https?:\/\/[\d\w\.\-]+:\d+/);
        resolve(match ? match[0] : null);
      } catch (e) {
        resolve(null);
      }
    });
  }

  async runDiagnosticPipeline(ocrResults) {
    if (!this.isReady) {
      await this.initialize();
    }

    const steps = [];
    const equipment = ocrResults.results;
    const rawText = ocrResults.rawText || this._buildContext(equipment);

    // Step 1: Fault Analysis
    steps.push({ status: 'analyzing', message: 'Analyzing equipment data with local LLM...', timestamp: new Date().toISOString() });

    const faultAnalysis = await this._analyzeFault(rawText, equipment);
    steps.push({ status: 'fault-identified', message: `Fault identified: ${faultAnalysis.faultType}`, timestamp: new Date().toISOString() });

    // Step 2: Root Cause + Fix (combined for efficiency)
    const diagnosis = await this._diagnoseAndRecommend(rawText, equipment, faultAnalysis);
    steps.push({ status: 'root-cause', message: `Root cause: ${diagnosis.rootCause.summary}`, timestamp: new Date().toISOString() });
    steps.push({ status: 'fix-recommended', message: `Recommended fix: ${diagnosis.fixRecommendation.primaryAction}`, timestamp: new Date().toISOString() });

    // Step 3: Work Order Generation
    const workOrder = this._buildWorkOrder(equipment, faultAnalysis, diagnosis);
    steps.push({ status: 'work-order-ready', message: 'Work order generated successfully', timestamp: new Date().toISOString() });

    return {
      pipeline: 'complete',
      steps,
      faultAnalysis,
      rootCause: diagnosis.rootCause,
      fixRecommendation: diagnosis.fixRecommendation,
      workOrder
    };
  }

  async _analyzeFault(rawText, equipment) {
    const prompt = `You are a telecom field technician AI assistant. Analyze the following equipment label data and identify potential faults or issues.

Equipment OCR Data:
${rawText}

Based on this equipment information, identify:
1. The most likely fault type (e.g., Signal Degradation, Port Failure, Power Issue, Configuration Drift, Connector Contamination, Hardware Aging)
2. Severity: critical, high, medium, or low
3. What components are likely affected
4. The estimated impact radius (how many subscribers/services affected)
5. Any anomalies you detect from the label data (e.g., old install date suggesting aging, environmental concerns)

Respond in this exact JSON format only, no other text:
{"faultType":"...","severity":"...","affectedComponents":["..."],"impactRadius":"...","detectedAnomalies":["..."],"confidence":0.XX}`;

    try {
      const response = await this._chat(prompt);
      const parsed = this._parseJson(response);
      return {
        faultType: parsed.faultType || 'Unknown',
        severity: parsed.severity || 'medium',
        affectedComponents: parsed.affectedComponents || [],
        impactRadius: parsed.impactRadius || 'Unknown',
        detectedAnomalies: parsed.detectedAnomalies || [],
        confidence: parsed.confidence || 0.7
      };
    } catch (err) {
      console.error('Fault analysis error:', err.message);
      return {
        faultType: 'Analysis Error',
        severity: 'medium',
        affectedComponents: ['Unknown'],
        impactRadius: 'Unable to determine',
        detectedAnomalies: [`LLM error: ${err.message}`],
        confidence: 0
      };
    }
  }

  async _diagnoseAndRecommend(rawText, equipment, faultAnalysis) {
    const prompt = `You are a telecom field technician AI. Given the equipment data and fault analysis below, provide a root cause diagnosis and fix recommendation.

Equipment OCR Data:
${rawText}

Fault Analysis:
- Type: ${faultAnalysis.faultType}
- Severity: ${faultAnalysis.severity}
- Affected: ${faultAnalysis.affectedComponents.join(', ')}
- Anomalies: ${faultAnalysis.detectedAnomalies.join('; ')}

Provide:
1. Root cause analysis with evidence chain
2. Step-by-step fix procedure
3. Required tools and parts

Respond in this exact JSON format only, no other text:
{
  "rootCause": {
    "summary": "one-line root cause",
    "details": "2-3 sentence explanation",
    "evidenceChain": ["evidence1", "evidence2", "evidence3"],
    "probability": 0.XX
  },
  "fixRecommendation": {
    "primaryAction": "one-line action description",
    "steps": ["step1", "step2", "step3", "step4", "step5"],
    "requiredTools": ["tool1", "tool2"],
    "parts": [{"name": "part name", "qty": 1, "partNumber": "XXX-XXX"}],
    "estimatedTime": "XX minutes",
    "skillLevel": "Tier X - Description"
  }
}`;

    try {
      const response = await this._chat(prompt);
      const parsed = this._parseJson(response);
      return {
        rootCause: {
          summary: parsed.rootCause?.summary || 'Unable to determine',
          details: parsed.rootCause?.details || 'The LLM was unable to generate a detailed analysis.',
          evidenceChain: parsed.rootCause?.evidenceChain || [],
          probability: parsed.rootCause?.probability || 0.5
        },
        fixRecommendation: {
          primaryAction: parsed.fixRecommendation?.primaryAction || 'Manual inspection required',
          steps: parsed.fixRecommendation?.steps || ['Perform visual inspection', 'Document findings', 'Escalate if needed'],
          requiredTools: parsed.fixRecommendation?.requiredTools || ['Multimeter', 'Visual inspection tools'],
          parts: parsed.fixRecommendation?.parts || [],
          estimatedTime: parsed.fixRecommendation?.estimatedTime || '30 minutes',
          skillLevel: parsed.fixRecommendation?.skillLevel || 'Tier 1 - General Technician'
        }
      };
    } catch (err) {
      console.error('Diagnosis error:', err.message);
      return {
        rootCause: {
          summary: 'Diagnosis unavailable — LLM error',
          details: err.message,
          evidenceChain: [],
          probability: 0
        },
        fixRecommendation: {
          primaryAction: 'Manual inspection required',
          steps: ['Perform visual inspection', 'Check connections', 'Escalate to senior technician'],
          requiredTools: ['Multimeter'],
          parts: [],
          estimatedTime: 'TBD',
          skillLevel: 'Tier 2 - Specialist'
        }
      };
    }
  }

  _buildWorkOrder(equipment, faultAnalysis, diagnosis) {
    const id = 'WO-' + Date.now().toString(36).toUpperCase().slice(-8);
    return {
      id,
      createdAt: new Date().toISOString(),
      status: 'DRAFT',
      priority: this._mapSeverityToPriority(faultAnalysis.severity),
      title: `${faultAnalysis.faultType} — ${equipment.equipmentId || equipment.model || 'Unknown Equipment'}`,
      description: diagnosis.rootCause.details,
      equipment: {
        id: equipment.equipmentId || 'N/A',
        manufacturer: equipment.manufacturer || 'N/A',
        model: equipment.model || 'N/A',
        serialNumber: equipment.serialNumber || 'N/A',
        location: equipment.location || 'N/A'
      },
      diagnosis: {
        faultType: faultAnalysis.faultType,
        severity: faultAnalysis.severity,
        rootCause: diagnosis.rootCause.summary,
        confidence: diagnosis.rootCause.probability
      },
      resolution: {
        action: diagnosis.fixRecommendation.primaryAction,
        steps: diagnosis.fixRecommendation.steps,
        tools: diagnosis.fixRecommendation.requiredTools,
        parts: diagnosis.fixRecommendation.parts,
        estimatedDuration: diagnosis.fixRecommendation.estimatedTime,
        requiredSkillLevel: diagnosis.fixRecommendation.skillLevel
      },
      metadata: {
        generatedBy: 'Foundry Local',
        aiModel: this.model,
        runtime: `on-device (${this.model.includes('npu') ? 'NPU / QNN Accelerated' : 'CPU'})`,
        endpoint: this.baseUrl,
        cloudDependency: 'none'
      }
    };
  }

  /**
   * Call Foundry Local's OpenAI-compatible chat completions endpoint
   */
  async _chat(prompt) {
    const body = JSON.stringify({
      model: this.model,
      messages: [
        {
          role: 'system',
          content: 'You are a telecom equipment diagnostic AI. Always respond with valid JSON only — no markdown, no code fences, no explanation outside the JSON object. Do not include any thinking or reasoning text.'
        },
        { role: 'user', content: prompt + '\n\nRespond ONLY with the JSON object, nothing else.' }
      ],
      temperature: 0.3,
      max_tokens: 2000
    });

    const response = await this._post('/v1/chat/completions', body);

    if (response.choices && response.choices[0] && response.choices[0].message) {
      return response.choices[0].message.content;
    }

    throw new Error('Unexpected API response format: ' + JSON.stringify(response).slice(0, 200));
  }

  _parseJson(text) {
    // Strip markdown code fences if present
    let cleaned = text.trim();
    cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '');
    // Strip <think>...</think> blocks (qwen3 models output reasoning in these)
    cleaned = cleaned.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
    // Also strip any text before the first { (common with thinking models)
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
      cleaned = cleaned.slice(firstBrace, lastBrace + 1);
    }
    try {
      return JSON.parse(cleaned);
    } catch (e) {
      // Try to fix common JSON issues (trailing commas, etc)
      cleaned = cleaned.replace(/,\s*}/g, '}').replace(/,\s*]/g, ']');
      return JSON.parse(cleaned);
    }
  }

  _mapSeverityToPriority(severity) {
    const map = { critical: 'P1 - Emergency', high: 'P2 - Urgent', medium: 'P3 - Standard', low: 'P4 - Planned' };
    return map[severity] || 'P3 - Standard';
  }

  _buildContext(equipment) {
    if (!equipment) return 'No equipment data available';
    return Object.entries(equipment)
      .filter(([k, v]) => v && k !== '_rawLines' && k !== '_detectedFieldCount' && typeof v !== 'object')
      .map(([k, v]) => `${k}: ${v}`)
      .join('\n') +
      (equipment.specifications ? '\nSpecifications: ' + JSON.stringify(equipment.specifications) : '');
  }

  // HTTP helpers
  _post(path, body) {
    return new Promise((resolve, reject) => {
      const url = new URL(path, this.baseUrl);
      const options = {
        hostname: url.hostname,
        port: url.port,
        path: url.pathname,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(body)
        },
        timeout: 180000 // 3 min timeout for NPU inference (first load can be slow)
      };

      const req = http.request(options, (res) => {
        let data = '';
        res.on('data', chunk => data += chunk);
        res.on('end', () => {
          try {
            resolve(JSON.parse(data));
          } catch (e) {
            reject(new Error(`Invalid JSON response: ${data.slice(0, 200)}`));
          }
        });
      });

      req.on('error', reject);
      req.on('timeout', () => { req.destroy(); reject(new Error('Request timed out')); });
      req.write(body);
      req.end();
    });
  }

  _get(path) {
    return new Promise((resolve, reject) => {
      const url = new URL(path, this.baseUrl);
      http.get(url.toString(), { timeout: 5000 }, (res) => {
        let data = '';
        res.on('data', chunk => data += chunk);
        res.on('end', () => {
          try {
            resolve(JSON.parse(data));
          } catch (e) {
            resolve(data);
          }
        });
      }).on('error', reject);
    });
  }

  /** GET with an explicit base URL (used during discovery) */
  _getWithBase(baseUrl, path) {
    return new Promise((resolve, reject) => {
      const url = new URL(path, baseUrl);
      http.get(url.toString(), { timeout: 3000 }, (res) => {
        let data = '';
        res.on('data', chunk => data += chunk);
        res.on('end', () => {
          if (res.statusCode >= 200 && res.statusCode < 400) {
            try { resolve(JSON.parse(data)); } catch (e) { resolve(data); }
          } else {
            reject(new Error(`HTTP ${res.statusCode}`));
          }
        });
      }).on('error', reject);
    });
  }
}

module.exports = FoundryLocal;
