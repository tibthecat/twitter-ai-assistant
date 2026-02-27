// Popup script — settings management v2

const $ = id => document.getElementById(id);

// ─── Load Saved Settings ────────────────────────────────────────────────────

chrome.runtime.sendMessage({ type: 'GET_SETTINGS' }, (settings) => {
  if (!settings) return;

  if (settings.apiEndpoint) {
    $('api-endpoint').value = settings.apiEndpoint;
  }
  if (settings.modelName) {
    $('model-name').value = settings.modelName;
  }
  // treat either endpoint or model name as enough to be "active"
  if (settings.apiEndpoint || settings.modelName) updateStatus(true);

  if (settings.userProfile) {
    const p = settings.userProfile;
    $('twitter-handle').value = p.handle || '';
    $('expertise').value = p.expertise || '';
    $('style').value = p.style || '';
    $('avoid').value = p.avoid || '';
    $('persona').value = p.twitter_persona || '';
  }

  if (settings.highlightSettings) {
    const h = settings.highlightSettings;
    $('highlight-enabled').checked = h.enabled !== false;
    if (h.topics?.length) $('topics').value = h.topics.join('\n');
    if (h.priorityAuthors?.length) $('priority-authors').value = h.priorityAuthors.join('\n');
    if (h.tierHigh != null) $('tier-high').value = h.tierHigh;
    if (h.tierMid != null) $('tier-mid').value = h.tierMid;
    if (h.lowReplyThreshold != null) $('low-reply-threshold').value = h.lowReplyThreshold;
    if (h.freshMinutes != null) $('fresh-minutes').value = h.freshMinutes;
  } else {
    // Load defaults into UI
    $('topics').value = [
      'solidity','ethereum','smart contract','defi','evm','mev','flashbots','arbitrage',
      'diffusion model','llm','ai agent','machine learning','rag',
      'ray tracing','rendering','shader','webgpu','three.js',
      'zero knowledge','zk proof','l2','rollup','audit'
    ].join('\n');
    $('priority-authors').value = [
      'samczsun','bytes032','0xOwenThurm','pashovkrum','DevDacian',
      'emollick','nader_dabit','FreyaHolmer','IQuilezles'
    ].join('\n');
  }
});


// ─── Tabs ───────────────────────────────────────────────────────────────────

document.querySelectorAll('.tab').forEach(tab => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
    document.querySelectorAll('.section').forEach(s => s.classList.remove('active'));
    tab.classList.add('active');
    $(`tab-${tab.dataset.tab}`).classList.add('active');
  });
});

// ─── Toggle API Key Visibility ───────────────────────────────────────────────

// no secrets to toggle when using local model

// ─── Save Config ────────────────────────────────────────────────────────────

$('save-config').addEventListener('click', async () => {
  let modelName = $('model-name').value.trim();
  const apiEndpoint = $('api-endpoint').value.trim() || 'http://localhost:11434';

  // when blank, the server will pick its own default model; warn the user to
  // make sure they understand that behaviour.
  if (!modelName) {
    showToast('Using server default model (no name specified)', '');
  }

  if (modelName) {
    const result = await resolveModel(apiEndpoint, modelName);
    if (!result.ok) {
      showToast(
        'Model "' + modelName + '" not found at ' + apiEndpoint + '. ' +
        'Check `ollama ls` output and remove any ":latest" tag if present.',
        'error'
      );
      return;
    }
    if (result.finalName && result.finalName !== modelName) {
      showToast(
        `Using model name "${result.finalName}" (stripped tag) instead of "${modelName}"`,
        ''
      );
      modelName = result.finalName;
    }
  }

  chrome.runtime.sendMessage({
    type: 'SAVE_SETTINGS',
    payload: { modelName, apiEndpoint }
  }, () => {
    updateStatus(!!modelName || !!apiEndpoint);
    showToast('✓ Saved! Refresh Twitter to activate', 'success');
  });
});

// ─── Save Profile ────────────────────────────────────────────────────────────

$('save-profile').addEventListener('click', () => {
  const userProfile = {
    handle: $('twitter-handle').value.trim(),
    expertise: $('expertise').value.trim(),
    style: $('style').value.trim(),
    avoid: $('avoid').value.trim(),
    twitter_persona: $('persona').value.trim()
  };

  chrome.runtime.sendMessage({
    type: 'SAVE_SETTINGS',
    payload: { userProfile }
  }, () => {
    showToast('✓ Profile saved!', 'success');
  });
});

// ─── Save Highlights ──────────────────────────────────────────────────────────

$('save-highlights').addEventListener('click', () => {
  const rawTopics = $('topics').value;
  const rawAuthors = $('priority-authors').value;

  // Parse: support both newline and comma separated
  const topics = rawTopics
    .split(/[\n,]/)
    .map(s => s.trim().toLowerCase())
    .filter(Boolean);

  const priorityAuthors = rawAuthors
    .split(/[\n,]/)
    .map(s => s.trim().replace('@', ''))
    .filter(Boolean);

  const tierHigh = parseInt($('tier-high').value, 10);
  const tierMid = parseInt($('tier-mid').value, 10);

  if (tierMid >= tierHigh) {
    showToast('Mid threshold must be < High', 'error');
    return;
  }

  const highlightSettings = {
    enabled: $('highlight-enabled').checked,
    topics,
    priorityAuthors,
    tierHigh,
    tierMid,
    lowReplyThreshold: parseInt($('low-reply-threshold').value, 10),
    freshMinutes: parseInt($('fresh-minutes').value, 10),
  };

  chrome.runtime.sendMessage({ type: 'SAVE_SETTINGS', payload: { highlightSettings } }, () => {
    showToast(`✓ Saved — ${topics.length} topics, ${priorityAuthors.length} authors`, 'success');
  });
});



function updateStatus(hasModel) {
  const dot = $('status-dot');
  const text = $('status-text');

  if (hasModel) {
    dot.classList.add('active');
    dot.classList.remove('error');
    text.textContent = 'Active — model configured';
    text.style.color = '#34d399';
  } else {
    dot.classList.remove('active');
    text.textContent = 'Not configured';
    text.style.color = '';
  }
}

// ─── Model validation helper ─────────────────────────────────────────────────

// fetch `/v1/models` from the given endpoint and check for the named model.
// returns { ok: bool, finalName?: string }
// ask the background worker to fetch `/v1/models` for us. avoids CORS errors
async function resolveModel(endpoint, name) {
  return new Promise(resolve => {
    chrome.runtime.sendMessage(
      { type: 'FETCH_MODELS', payload: { apiEndpoint: endpoint } },
      res => {
        if (chrome.runtime.lastError) {
          console.warn('[AI Assistant] FETCH_MODELS failed:', chrome.runtime.lastError.message);
          resolve({ ok: false });
          return;
        }
        if (!res || res.error || !Array.isArray(res.models)) {
          resolve({ ok: false });
          return;
        }
        const models = res.models.map(m => m.name);
        if (models.includes(name)) return resolve({ ok: true, finalName: name });
        const stripped = name.replace(/:latest$/, '');
        if (stripped !== name && models.includes(stripped)) return resolve({ ok: true, finalName: stripped });
        resolve({ ok: false });
      }
    );
  });
}

// ─── Toast ───────────────────────────────────────────────────────────────────

function showToast(msg, type = '') {
  const toast = $('toast');
  toast.textContent = msg;
  toast.className = `toast ${type}`;

  // Force reflow
  void toast.offsetHeight;
  toast.classList.add('show');

  setTimeout(() => toast.classList.remove('show'), 2500);
}
