// Popup script — settings management v2

const $ = id => document.getElementById(id);

// ─── Load Saved Settings ────────────────────────────────────────────────────

chrome.runtime.sendMessage({ type: 'GET_SETTINGS' }, (settings) => {
  if (!settings) return;

  if (settings.apiKey) {
    $('api-key').value = settings.apiKey;
    updateStatus(true);
  }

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

$('toggle-key').addEventListener('click', () => {
  const input = $('api-key');
  const isHidden = input.type === 'password';
  input.type = isHidden ? 'text' : 'password';
  $('toggle-key').textContent = isHidden ? '🔒' : '👁';
});

// ─── Save Config ────────────────────────────────────────────────────────────

$('save-config').addEventListener('click', () => {
  const apiKey = $('api-key').value.trim();

  if (!apiKey) {
    showToast('Please enter your API key', 'error');
    return;
  }

  if (!apiKey.startsWith('sk-ant')) {
    showToast('Invalid key format', 'error');
    return;
  }

  chrome.runtime.sendMessage({
    type: 'SAVE_SETTINGS',
    payload: { apiKey }
  }, () => {
    updateStatus(true);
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



function updateStatus(hasKey) {
  const dot = $('status-dot');
  const text = $('status-text');

  if (hasKey) {
    dot.classList.add('active');
    dot.classList.remove('error');
    text.textContent = 'Active — API key configured';
    text.style.color = '#34d399';
  } else {
    dot.classList.remove('active');
    text.textContent = 'Not configured';
    text.style.color = '';
  }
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
