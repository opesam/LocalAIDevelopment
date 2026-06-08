/**
 * Telecom Field Tech — Main Renderer Application
 * Orchestrates OCR scanning, AI diagnosis, and work order generation
 */

// Application State
const state = {
  currentView: 'scan',
  ocrResult: null,
  diagnosisResult: null,
  workOrder: null,
  history: []
};

// DOM Elements
const views = document.querySelectorAll('.view');
const navItems = document.querySelectorAll('.nav-item');
const uploadZone = document.getElementById('upload-zone');
const btnUpload = document.getElementById('btn-upload');
const sampleGrid = document.getElementById('sample-grid');
const scanPreview = document.getElementById('scan-preview');
const previewImage = document.getElementById('preview-image');
const ocrResults = document.getElementById('ocr-results');
const resultsGrid = document.getElementById('results-grid');
const ocrConfidence = document.getElementById('ocr-confidence');
const btnRunDiagnosis = document.getElementById('btn-run-diagnosis');
const btnClearScan = document.getElementById('btn-clear-scan');
const processingOverlay = document.getElementById('processing-overlay');
const processingTitle = document.getElementById('processing-title');
const processingSubtitle = document.getElementById('processing-subtitle');
const processingSteps = document.getElementById('processing-steps');

// Navigation
navItems.forEach(item => {
  item.addEventListener('click', () => {
    const targetView = item.dataset.view;
    switchView(targetView);
  });
});

// Initialize AI services and update status indicators
(async function initServices() {
  const ocrDot = document.getElementById('ocr-status-dot');
  const ocrText = document.getElementById('ocr-status-text');
  const foundryDot = document.getElementById('foundry-status-dot');
  const foundryText = document.getElementById('foundry-status-text');

  // Initialize OCR
  try {
    const ocrStatus = await window.electronAPI.ocrInitialize();
    ocrDot.className = 'status-indicator status-online';
    ocrText.textContent = 'Windows AI APIs';
  } catch (e) {
    ocrDot.className = 'status-indicator status-error';
    ocrText.textContent = 'OCR Unavailable';
  }

  // Initialize Foundry Local
  try {
    const foundryStatus = await window.electronAPI.foundryInitialize();
    foundryDot.className = 'status-indicator status-online';
    const model = foundryStatus?.model || 'Connected';
    const runtime = foundryStatus?.runtime || '';
    foundryText.textContent = `Foundry Local${runtime ? ' • ' + runtime : ''}`;
  } catch (e) {
    foundryDot.className = 'status-indicator status-error';
    foundryText.textContent = 'Foundry Offline';
  }
})();

function switchView(viewName) {
  state.currentView = viewName;
  views.forEach(v => v.classList.remove('active'));
  navItems.forEach(n => n.classList.remove('active'));

  document.getElementById(`view-${viewName}`).classList.add('active');
  document.querySelector(`[data-view="${viewName}"]`).classList.add('active');
}

// Upload handlers
btnUpload.addEventListener('click', async (e) => {
  e.stopPropagation();
  const imageData = await window.electronAPI.selectImage();
  if (imageData) {
    await processUploadedImage(imageData);
  }
});

uploadZone.addEventListener('click', async () => {
  const imageData = await window.electronAPI.selectImage();
  if (imageData) {
    await processUploadedImage(imageData);
  }
});

// Drag and drop
uploadZone.addEventListener('dragover', (e) => {
  e.preventDefault();
  uploadZone.classList.add('drag-over');
});

uploadZone.addEventListener('dragleave', () => {
  uploadZone.classList.remove('drag-over');
});

uploadZone.addEventListener('drop', async (e) => {
  e.preventDefault();
  uploadZone.classList.remove('drag-over');
  const files = e.dataTransfer.files;
  if (files.length > 0) {
    const file = files[0];
    if (file.type.startsWith('image/')) {
      const reader = new FileReader();
      reader.onload = async (ev) => {
        const imageData = {
          path: file.path || file.name,
          name: file.name,
          data: ev.target.result.split(',')[1],
          mimeType: file.type
        };
        await processUploadedImage(imageData);
      };
      reader.readAsDataURL(file);
    }
  }
});

async function processUploadedImage(imageData) {
  showProcessing('Initializing OCR Engine', 'Loading Windows.Media.Ocr model...');

  scanPreview.style.display = 'flex';
  previewImage.innerHTML = `<img src="data:${imageData.mimeType};base64,${imageData.data}" alt="Equipment label">`;

  try {
    addProcessingStep('Initializing Windows AI OCR engine...', 'active');
    const ocrStatus = await window.electronAPI.ocrInitialize();
    updateLastStep('done');

    addProcessingStep(`Running on-device OCR (${ocrStatus?.engine || 'Windows.Media.Ocr'})...`, 'active');
    updateProcessing('Processing Image', 'Extracting text from image...');
    const result = await window.electronAPI.ocrProcessImage(imageData);
    updateLastStep('done');

    addProcessingStep(`Parsed ${result.words || 0} words, extracting fields...`, 'active');
    await delay(300);
    updateLastStep('done');

    state.ocrResult = result;
    displayOcrResults(result);
    hideProcessing();
  } catch (err) {
    hideProcessing();
    console.error('OCR Error:', err);
    // Show error in UI
    ocrResults.style.display = 'block';
    resultsGrid.innerHTML = `<div style="color:var(--system-critical);padding:16px;">
      <strong>OCR Error:</strong> ${err.message || err}<br>
      <small>Check that Windows OCR is available and the image is readable.</small>
    </div>`;
  }
}

// Sample labels
async function loadSampleLabels() {
  const samples = await window.electronAPI.getSampleLabels();
  const sampleMeta = {
    'fiber-optic-panel': { icon: '🔵', title: 'Fiber Optic Panel', desc: 'Corning 24-port SC/APC patch panel' },
    'network-switch': { icon: '🟢', title: 'Network Switch', desc: 'Cisco Catalyst 9300 aggregation switch' },
    'power-unit': { icon: '🟡', title: 'Power Unit', desc: 'APC Smart-UPS 3000VA rack-mount' }
  };

  sampleGrid.innerHTML = samples.map(name => {
    const meta = sampleMeta[name] || { icon: '📋', title: name, desc: 'Sample equipment label' };
    return `
      <div class="sample-card" data-sample="${name}">
        <div class="sample-card-icon">${meta.icon}</div>
        <div class="sample-card-info">
          <h4>${meta.title}</h4>
          <p>${meta.desc}</p>
        </div>
      </div>
    `;
  }).join('');

  document.querySelectorAll('.sample-card').forEach(card => {
    card.addEventListener('click', () => loadSample(card.dataset.sample));
  });
}

async function loadSample(sampleName) {
  showProcessing('Loading Sample', 'Reading equipment label data...');

  const labelData = await window.electronAPI.loadSampleLabel(sampleName);
  if (!labelData) {
    hideProcessing();
    return;
  }

  scanPreview.style.display = 'flex';
  const rawText = [
    `┌─────────────────────────────────────────┐`,
    `│  EQUIPMENT IDENTIFICATION LABEL         │`,
    `├─────────────────────────────────────────┤`,
    `│  ID: ${labelData.equipmentId.padEnd(33)}│`,
    `│  MFG: ${labelData.manufacturer.padEnd(32)}│`,
    `│  MODEL: ${labelData.model.padEnd(30).slice(0,30)}│`,
    `│  S/N: ${labelData.serialNumber.padEnd(32)}│`,
    `│  INSTALLED: ${labelData.installDate.padEnd(26)}│`,
    `│  LOCATION: ${labelData.location.padEnd(27).slice(0,27)}│`,
    `├─────────────────────────────────────────┤`,
    ...Object.entries(labelData.specifications).map(([k, v]) =>
      `│  ${k.toUpperCase()}: ${String(v).padEnd(36 - k.length).slice(0, 36 - k.length)}│`
    ),
    `└─────────────────────────────────────────┘`
  ].join('\n');

  previewImage.innerHTML = `<div class="label-preview">${rawText}</div>`;

  try {
    addProcessingStep('Initializing OCR engine...', 'active');
    await window.electronAPI.ocrInitialize();
    updateLastStep('done');

    addProcessingStep('Processing structured label data...', 'active');
    updateProcessing('Processing Label', 'Parsing equipment metadata...');
    const result = await window.electronAPI.ocrProcessLabel(labelData);
    updateLastStep('done');

    addProcessingStep('Label data ready', 'active');
    await delay(300);
    updateLastStep('done');

    state.ocrResult = result;
    displayOcrResults(result);
    hideProcessing();
  } catch (err) {
    hideProcessing();
    console.error('Sample processing error:', err);
  }
}

function displayOcrResults(result) {
  ocrResults.style.display = 'block';

  const confidence = (result.confidence * 100).toFixed(1);
  ocrConfidence.textContent = `${confidence}% confidence`;
  ocrConfidence.className = `confidence-badge ${result.confidence > 0.9 ? 'confidence-high' : 'confidence-medium'}`;

  const data = result.results;
  const fields = [
    { label: 'Equipment ID', value: data.equipmentId },
    { label: 'Manufacturer', value: data.manufacturer },
    { label: 'Model', value: data.model },
    { label: 'Serial Number', value: data.serialNumber },
    { label: 'Install Date', value: data.installDate },
    { label: 'Location', value: data.location },
    ...Object.entries(data.specifications || {}).map(([k, v]) => ({
      label: k.replace(/([A-Z])/g, ' $1').replace(/^./, s => s.toUpperCase()),
      value: String(v)
    }))
  ];

  // Show raw OCR text if available
  const rawSection = result.rawText ? `
    <details style="margin-bottom:16px;">
      <summary style="font:var(--type-caption);color:var(--text-tertiary);cursor:pointer;margin-bottom:8px;">Raw OCR Text (${result.words || 0} words detected)</summary>
      <pre style="font-family:var(--font-mono);font-size:11px;color:var(--text-secondary);background:var(--bg-subtle);padding:12px;border-radius:var(--radius-small);white-space:pre-wrap;max-height:150px;overflow-y:auto;">${result.rawText}</pre>
    </details>
  ` : '';

  resultsGrid.innerHTML = rawSection + fields.map(f => `
    <div class="result-item">
      <div class="label">${f.label}</div>
      <div class="value">${f.value}</div>
    </div>
  `).join('');
}

// Run Diagnosis
btnRunDiagnosis.addEventListener('click', async () => {
  if (!state.ocrResult) return;

  showProcessing('Running AI Diagnosis', 'Foundry Local agentic pipeline starting...');

  try {
    addProcessingStep('Connecting to Foundry Local...', 'active');
    await window.electronAPI.foundryInitialize();
    updateLastStep('done');

    addProcessingStep('Running fault analysis (local LLM)...', 'active');
    updateProcessing('AI Diagnosis', 'Foundry Local is analyzing equipment data...');

    const result = await window.electronAPI.foundryRunDiagnosis(state.ocrResult);

    // Update processing steps to show completion
    processingSteps.innerHTML = '';
    result.steps.forEach(step => {
      addProcessingStep(step.message, 'done');
    });

    await delay(800);
    hideProcessing();

    state.diagnosisResult = result;
    state.workOrder = result.workOrder;
    displayDiagnosis(result);
    displayWorkOrder(result.workOrder);
    addToHistory(result);

    // Switch to diagnosis view
    switchView('diagnosis');
  } catch (err) {
    hideProcessing();
    console.error('Diagnosis error:', err);
  }
});

function displayDiagnosis(result) {
  const container = document.getElementById('diagnosis-container');

  container.innerHTML = `
    <!-- Pipeline Summary -->
    <div class="diagnosis-card">
      <div class="diagnosis-card-header">
        <div class="card-icon pipeline">🔄</div>
        <h3>Diagnostic Pipeline Complete</h3>
      </div>
      <div class="pipeline-timeline">
        ${result.steps.map(step => `
          <div class="pipeline-step completed">
            <div class="step-dot"></div>
            <span>${step.message}</span>
            <span class="step-time">${new Date(step.timestamp).toLocaleTimeString()}</span>
          </div>
        `).join('')}
      </div>
    </div>

    <!-- Fault Analysis -->
    <div class="diagnosis-card">
      <div class="diagnosis-card-header">
        <div class="card-icon fault">⚠️</div>
        <h3>Fault Analysis</h3>
        <span class="severity-tag severity-${result.faultAnalysis.severity}">${result.faultAnalysis.severity.toUpperCase()}</span>
      </div>
      <p class="diagnosis-detail">
        <strong>Type:</strong> ${result.faultAnalysis.faultType}<br>
        <strong>Impact:</strong> ${result.faultAnalysis.impactRadius}<br>
        <strong>Confidence:</strong> ${(result.faultAnalysis.confidence * 100).toFixed(1)}%
      </p>
      <p class="diagnosis-detail"><strong>Detected Anomalies:</strong></p>
      <ul class="evidence-list">
        ${result.faultAnalysis.detectedAnomalies.map(a => `<li>${a}</li>`).join('')}
      </ul>
    </div>

    <!-- Root Cause -->
    <div class="diagnosis-card">
      <div class="diagnosis-card-header">
        <div class="card-icon root-cause">🔍</div>
        <h3>Root Cause Analysis</h3>
      </div>
      <p class="diagnosis-detail"><strong>${result.rootCause.summary}</strong></p>
      <p class="diagnosis-detail">${result.rootCause.details}</p>
      <p class="diagnosis-detail" style="margin-top:12px"><strong>Evidence Chain:</strong></p>
      <ul class="evidence-list">
        ${result.rootCause.evidenceChain.map(e => `<li>${e}</li>`).join('')}
      </ul>
    </div>

    <!-- Fix Recommendation -->
    <div class="diagnosis-card">
      <div class="diagnosis-card-header">
        <div class="card-icon fix">✅</div>
        <h3>Recommended Fix</h3>
      </div>
      <p class="diagnosis-detail"><strong>${result.fixRecommendation.primaryAction}</strong></p>
      <p class="diagnosis-detail">Estimated time: ${result.fixRecommendation.estimatedTime} • Skill: ${result.fixRecommendation.skillLevel}</p>

      <ol class="fix-steps">
        ${result.fixRecommendation.steps.map(s => `<li>${s}</li>`).join('')}
      </ol>

      <h4 style="font-size:13px; margin-top:20px; margin-bottom:8px; color:var(--text-secondary);">Required Tools</h4>
      <div class="tools-grid">
        ${result.fixRecommendation.requiredTools.map(t => `<div class="tool-chip">🔧 ${t}</div>`).join('')}
      </div>

      ${result.fixRecommendation.parts.length > 0 ? `
        <h4 style="font-size:13px; margin-top:20px; margin-bottom:8px; color:var(--text-secondary);">Required Parts</h4>
        <div class="parts-grid">
          ${result.fixRecommendation.parts.map(p => `
            <div class="part-chip">
              <div class="part-name">${p.name} (×${p.qty})</div>
              <div class="part-number">${p.partNumber}</div>
            </div>
          `).join('')}
        </div>
      ` : ''}
    </div>
  `;
}

function displayWorkOrder(wo) {
  const container = document.getElementById('workorder-container');

  container.innerHTML = `
    <div class="workorder-header-card">
      <div>
        <div class="wo-title">${wo.title}</div>
        <div class="wo-meta">
          <span class="wo-meta-item"><strong>Priority:</strong> ${wo.priority}</span>
          <span class="wo-meta-item"><strong>Status:</strong> ${wo.status}</span>
          <span class="wo-meta-item"><strong>Created:</strong> ${new Date(wo.createdAt).toLocaleString()}</span>
        </div>
      </div>
      <div class="wo-actions">
        <div class="wo-id">${wo.id}</div>
        <button class="btn btn-success" id="btn-save-wo">
          💾 Export Work Order
        </button>
      </div>
    </div>

    <div class="wo-section">
      <h3>Equipment Details</h3>
      <div class="results-grid">
        <div class="result-item"><div class="label">Equipment ID</div><div class="value">${wo.equipment.id}</div></div>
        <div class="result-item"><div class="label">Manufacturer</div><div class="value">${wo.equipment.manufacturer}</div></div>
        <div class="result-item"><div class="label">Model</div><div class="value">${wo.equipment.model}</div></div>
        <div class="result-item"><div class="label">Serial Number</div><div class="value">${wo.equipment.serialNumber}</div></div>
        <div class="result-item"><div class="label">Location</div><div class="value">${wo.equipment.location}</div></div>
      </div>
    </div>

    <div class="wo-section">
      <h3>Diagnosis Summary</h3>
      <p class="diagnosis-detail">${wo.description}</p>
      <div class="results-grid" style="margin-top:12px">
        <div class="result-item"><div class="label">Fault Type</div><div class="value">${wo.diagnosis.faultType}</div></div>
        <div class="result-item"><div class="label">Root Cause</div><div class="value">${wo.diagnosis.rootCause}</div></div>
        <div class="result-item"><div class="label">Severity</div><div class="value">${wo.diagnosis.severity}</div></div>
        <div class="result-item"><div class="label">AI Confidence</div><div class="value">${(wo.diagnosis.confidence * 100).toFixed(0)}%</div></div>
      </div>
    </div>

    <div class="wo-section">
      <h3>Resolution Steps</h3>
      <p class="diagnosis-detail"><strong>Action:</strong> ${wo.resolution.action}</p>
      <p class="diagnosis-detail"><strong>Duration:</strong> ${wo.resolution.estimatedDuration} • <strong>Skill Level:</strong> ${wo.resolution.requiredSkillLevel}</p>
      <ol class="fix-steps">
        ${wo.resolution.steps.map(s => `<li>${s}</li>`).join('')}
      </ol>
    </div>

    <div class="wo-section">
      <h3>Metadata</h3>
      <div class="results-grid">
        <div class="result-item"><div class="label">Generated By</div><div class="value">${wo.metadata.generatedBy}</div></div>
        <div class="result-item"><div class="label">AI Model</div><div class="value">${wo.metadata.aiModel}</div></div>
        <div class="result-item"><div class="label">Runtime</div><div class="value">${wo.metadata.runtime}</div></div>
        <div class="result-item"><div class="label">Cloud Dependency</div><div class="value">${wo.metadata.cloudDependency}</div></div>
      </div>
    </div>
  `;

  document.getElementById('btn-save-wo').addEventListener('click', async () => {
    const savedPath = await window.electronAPI.saveWorkOrder(wo);
    if (savedPath) {
      const btn = document.getElementById('btn-save-wo');
      btn.textContent = '✓ Saved!';
      setTimeout(() => { btn.innerHTML = '💾 Export Work Order'; }, 2000);
    }
  });
}

function addToHistory(result) {
  state.history.unshift({
    id: result.workOrder.id,
    title: result.faultAnalysis.faultType,
    equipment: result.workOrder.equipment.id,
    severity: result.faultAnalysis.severity,
    timestamp: new Date()
  });
  updateHistoryView();
}

function updateHistoryView() {
  const container = document.getElementById('history-container');
  if (state.history.length === 0) return;

  container.innerHTML = state.history.map(item => `
    <div class="history-item">
      <div class="history-icon">
        <svg viewBox="0 0 20 20" width="20" height="20"><path d="M10 2a8 8 0 100 16 8 8 0 000-16zm1 11H9v-2h2v2zm0-4H9V5h2v4z" fill="currentColor"/></svg>
      </div>
      <div class="history-info">
        <h4>${item.title}</h4>
        <p>${item.equipment} • ${item.severity}</p>
      </div>
      <div class="history-time">${item.timestamp.toLocaleTimeString()}</div>
    </div>
  `).join('');
}

// Clear scan
btnClearScan.addEventListener('click', () => {
  scanPreview.style.display = 'none';
  ocrResults.style.display = 'none';
  state.ocrResult = null;
  previewImage.innerHTML = '';
  resultsGrid.innerHTML = '';
});

// Processing overlay helpers
function showProcessing(title, subtitle) {
  processingTitle.textContent = title;
  processingSubtitle.textContent = subtitle;
  processingSteps.innerHTML = '';
  processingOverlay.style.display = 'flex';
}

function updateProcessing(title, subtitle) {
  processingTitle.textContent = title;
  processingSubtitle.textContent = subtitle;
}

function hideProcessing() {
  processingOverlay.style.display = 'none';
}

function addProcessingStep(text, status) {
  const step = document.createElement('div');
  step.className = 'processing-step';
  step.innerHTML = `
    <span class="step-icon ${status}">${status === 'done' ? '✓' : ''}</span>
    <span>${text}</span>
  `;
  processingSteps.appendChild(step);
}

function updateLastStep(status) {
  const steps = processingSteps.querySelectorAll('.processing-step');
  if (steps.length > 0) {
    const lastStep = steps[steps.length - 1];
    const icon = lastStep.querySelector('.step-icon');
    icon.className = `step-icon ${status}`;
    icon.textContent = status === 'done' ? '✓' : '';
  }
}

function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// === Theme Toggle ===
const btnThemeToggle = document.getElementById('btn-theme-toggle');
let isDarkMode = true;

function setTheme(dark) {
  isDarkMode = dark;
  if (dark) {
    document.body.classList.remove('light');
  } else {
    document.body.classList.add('light');
  }
  // Update native titlebar overlay
  window.electronAPI.setTheme(dark ? 'dark' : 'light');
  // Update toggle icon
  const icon = document.getElementById('theme-icon-dark');
  if (dark) {
    icon.innerHTML = '<path d="M8 1a7 7 0 100 14A7 7 0 008 1zm0 12.5a5.5 5.5 0 010-11v11z" fill="currentColor"/>';
  } else {
    icon.innerHTML = '<circle cx="8" cy="8" r="3.5" fill="currentColor"/><path d="M8 0v2M8 14v2M0 8h2M14 8h2M2.3 2.3l1.4 1.4M12.3 12.3l1.4 1.4M2.3 13.7l1.4-1.4M12.3 3.7l1.4-1.4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>';
  }
  localStorage.setItem('theme', dark ? 'dark' : 'light');
}

btnThemeToggle.addEventListener('click', () => {
  setTheme(!isDarkMode);
});

// Initialize
document.addEventListener('DOMContentLoaded', () => {
  loadSampleLabels();
  // Restore saved theme
  const savedTheme = localStorage.getItem('theme');
  if (savedTheme === 'light') {
    setTheme(false);
  }
});
