// Twitter AI Reply Assistant - Content Script v2
// Features: AI reply suggestions + Tweet scoring/highlighting

(function () {
  'use strict';

  const DEBOUNCE_MS = 600;
  let settings = null;
  let highlightConfig = null;

  // ─── Default Highlight Config ─────────────────────────────────────────────

  const DEFAULT_HIGHLIGHT = {
    enabled: true,
    topics: ['solidity', 'ethereum', 'smart contract', 'defi', 'evm', 'blockchain',
             'mev', 'flashbots', 'arbitrage', 'liquidation', 'on-chain', 'web3',
             'diffusion model', 'stable diffusion', 'llm', 'ai agent', 'machine learning',
             'neural network', 'fine-tuning', 'rag', 'embeddings',
             'ray tracing', 'rendering', 'shader', 'webgpu', 'three.js', 'graphics',
             'zero knowledge', 'zk proof', 'l2', 'rollup', 'audit', 'vulnerability'],
    priorityAuthors: ['samczsun', 'bytes032', '0xOwenThurm', 'pashovkrum', 'DevDacian',
                      'emollick', 'nader_dabit', 'FreyaHolmer', 'IQuilezles'],
    tierHigh: 70,
    tierMid: 40,
    lowReplyThreshold: 5,
    freshMinutes: 45,
  };

  // Score weights (must sum to 100)
  const W = {
    TOPIC_MATCH:    40,
    PRIORITY_AUTHOR: 20,
    LOW_REPLIES:    20,
    FRESHNESS:      10,
    ENGAGEMENT:     10,
  };

  // ─── Init ─────────────────────────────────────────────────────────────────

  async function init() {
    settings = await getSettings();
    highlightConfig = buildHighlightConfig(settings.highlightSettings);

    // we used to bail out if no model name was set, but the background worker now
    // handles an undefined model by letting the server choose its default. that
    // makes it possible to operate with an empty field (e.g. when you just want
    // to hit whatever model ollama is currently serving).
    if (!settings.modelName) {
      console.log('[AI Assistant] No model name set – replies will use server default model.');
    }
    startObserver();
  }

  function buildHighlightConfig(saved) {
    if (!saved) return DEFAULT_HIGHLIGHT;
    return {
      ...DEFAULT_HIGHLIGHT,
      ...saved,
      topics: (saved.topics && saved.topics.length) ? saved.topics : DEFAULT_HIGHLIGHT.topics,
      priorityAuthors: (saved.priorityAuthors && saved.priorityAuthors.length)
        ? saved.priorityAuthors : DEFAULT_HIGHLIGHT.priorityAuthors,
    };
  }

  function getSettings() {
    return new Promise(resolve => {
      chrome.runtime.sendMessage({ type: 'GET_SETTINGS' }, res => {
        if (chrome.runtime.lastError) {
          // background worker may have reloaded; return empty settings and continue
          console.warn('[AI Assistant] getSettings failed:', chrome.runtime.lastError.message);
          resolve({});
        } else {
          resolve(res || {});
        }
      });
    });
  }

  // ─── Observer ─────────────────────────────────────────────────────────────

  function startObserver() {
    processAllTweets();
    const obs = new MutationObserver(debounce(processAllTweets, DEBOUNCE_MS));
    obs.observe(document.body, { childList: true, subtree: true });
  }

  function processAllTweets() {
    document
      .querySelectorAll('article[data-testid="tweet"]:not([data-ai-injected])')
      .forEach(processTweet);
  }

  function processTweet(article) {
    article.setAttribute('data-ai-injected', 'true');

    const actionBar = article.querySelector('[role="group"]');
    if (!actionBar || actionBar.querySelector('.ai-reply-btn')) return;

    const data = extractTweetData(article);

    // Score & highlight
    if (highlightConfig.enabled) {
      const scoreResult = scoreTweet(data, article);
      injectScoreBadge(article, scoreResult);
    }

    // AI Reply button
    const btn = createAIButton();
    btn.addEventListener('click', e => {
      e.preventDefault();
      e.stopPropagation();
      handleAIButtonClick(article, data);
    });
    actionBar.appendChild(btn);
  }

  // ─── Scorer Engine ────────────────────────────────────────────────────────

  function scoreTweet(data, article) {
    const cfg = highlightConfig;
    let score = 0;
    const signals = [];

    // 1. Topic match (0–40)
    const topicResult = scoreTopics(data.text, cfg.topics);
    if (topicResult.score > 0) {
      score += topicResult.score;
      signals.push({ label: 'topic', detail: topicResult.matched.slice(0, 3).join(', '), pts: topicResult.score });
    }

    // 2. Priority author (0–20)
    const authorNorm = (data.author || '').toLowerCase().replace('@', '');
    const isPriority = cfg.priorityAuthors.some(a => a.toLowerCase() === authorNorm);
    if (isPriority) {
      score += W.PRIORITY_AUTHOR;
      signals.push({ label: 'priority author', detail: `@${data.author}`, pts: W.PRIORITY_AUTHOR });
    }

    // 3. Low replies — first mover (0–20)
    const replyCount = extractReplyCount(article);
    if (replyCount !== null && replyCount < cfg.lowReplyThreshold) {
      const pts = replyCount === 0
        ? W.LOW_REPLIES
        : Math.round(W.LOW_REPLIES * (1 - replyCount / cfg.lowReplyThreshold));
      score += pts;
      const detail = replyCount === 0 ? 'no replies yet' : `only ${replyCount} repl${replyCount === 1 ? 'y' : 'ies'}`;
      signals.push({ label: 'first mover', detail, pts });
    }

    // 4. Freshness (0–10)
    const ageMin = extractTweetAge(article);
    if (ageMin !== null && ageMin < cfg.freshMinutes) {
      const pts = Math.round(W.FRESHNESS * (1 - ageMin / cfg.freshMinutes));
      score += pts;
      signals.push({ label: 'fresh', detail: `${Math.round(ageMin)}m ago`, pts });
    }

    // 5. Engagement signal — quality proxy (0–10)
    const engagement = extractEngagement(article);
    if (engagement !== null && engagement > 50) {
      const pts = Math.min(W.ENGAGEMENT, Math.round(W.ENGAGEMENT * Math.log10(engagement) / 3));
      score += pts;
      signals.push({ label: 'engagement', detail: formatNum(engagement), pts });
    }

    score = Math.min(100, Math.max(0, Math.round(score)));
    const tier = score >= cfg.tierHigh ? 'high' : score >= cfg.tierMid ? 'mid' : 'low';
    return { score, tier, signals };
  }

  function scoreTopics(text, topics) {
    if (!text) return { score: 0, matched: [] };
    const lower = text.toLowerCase();
    const matched = topics.filter(t => lower.includes(t.toLowerCase()));
    if (!matched.length) return { score: 0, matched: [] };
    const score = Math.min(W.TOPIC_MATCH, Math.round(W.TOPIC_MATCH * (1 - Math.exp(-0.7 * matched.length))));
    return { score, matched };
  }

  function extractReplyCount(article) {
    try {
      const replyBtn = article.querySelector('[data-testid="reply"]');
      if (!replyBtn) return null;

      // Look for count span near reply button
      const parent = replyBtn.closest('div');
      if (parent) {
        const spans = parent.querySelectorAll('span');
        for (const s of spans) {
          const txt = (s.textContent || '').trim();
          if (/^\d+$/.test(txt)) return parseInt(txt, 10);
          if (/^\d+(\.\d+)?K$/.test(txt)) return parseFloat(txt) * 1000;
        }
      }

      const aria = replyBtn.getAttribute('aria-label') || '';
      if (/^reply$/i.test(aria.trim())) return 0;
      return null;
    } catch { return null; }
  }

  function extractTweetAge(article) {
    try {
      const timeEl = article.querySelector('time');
      if (!timeEl) return null;
      const dt = timeEl.getAttribute('datetime');
      if (!dt) return null;
      return (Date.now() - new Date(dt).getTime()) / 60000;
    } catch { return null; }
  }

  function extractEngagement(article) {
    try {
      let total = 0;
      article.querySelectorAll('[data-testid="like"], [data-testid="retweet"]').forEach(btn => {
        btn.querySelectorAll('span').forEach(s => {
          const txt = (s.textContent || '').trim();
          if (txt.endsWith('K')) total += parseFloat(txt) * 1000;
          else if (/^\d+$/.test(txt)) total += parseInt(txt, 10);
        });
      });
      return total > 0 ? total : null;
    } catch { return null; }
  }

  function formatNum(n) {
    return n >= 1000 ? `${(n / 1000).toFixed(1)}K` : String(n);
  }

  // ─── Score Badge ──────────────────────────────────────────────────────────

  function injectScoreBadge(article, { score, tier, signals }) {
    // Apply border highlight to the article
    if (tier === 'high') article.classList.add('ai-highlight-high');
    else if (tier === 'mid') article.classList.add('ai-highlight-mid');

    // Skip badge for low-score tweets to reduce noise
    // TODO: might enable it later
    //if (tier === 'low' && score < 15) return;

    const badge = document.createElement('div');
    badge.className = `ai-score-badge ai-tier-${tier}`;

    const icon = tier === 'high' ? '⚡' : tier === 'mid' ? '◆' : '·';
    badge.innerHTML = `<span class="ai-score-icon">${icon}</span><span class="ai-score-num">${score}</span>`;

    // Tooltip
    const tipBody = signals.length
      ? signals.map(s => `+${s.pts} ${s.label}${s.detail ? ` (${s.detail})` : ''}`).join('\n')
      : 'No strong signals';
    badge.title = `Relevance: ${score}/100\n─────────────\n${tipBody}`;

    article.style.position = 'relative';
    article.appendChild(badge);
  }

  // ─── AI Reply Button ──────────────────────────────────────────────────────

  function createAIButton() {
    const btn = document.createElement('button');
    btn.className = 'ai-reply-btn';
    btn.innerHTML = `
      <div class="ai-btn-inner">
        <svg class="ai-icon" viewBox="0 0 24 24" fill="none">
          <path d="M12 2L13.5 8.5L20 10L13.5 11.5L12 18L10.5 11.5L4 10L10.5 8.5L12 2Z" fill="currentColor"/>
          <path d="M19 15L19.75 17.25L22 18L19.75 18.75L19 21L18.25 18.75L16 18L18.25 17.25L19 15Z" fill="currentColor" opacity="0.7"/>
        </svg>
        <span class="ai-btn-label">AI Reply</span>
      </div>`;
    btn.title = 'Generate AI reply suggestions';
    return btn;
  }

  // ─── AI Reply Panel ───────────────────────────────────────────────────────

  async function handleAIButtonClick(article, data) {
    const existing = document.querySelector('.ai-reply-panel');
    if (existing) {
      if (existing.closest('article') === article) { existing.remove(); return; }
      existing.remove();
    }

    const panel = document.createElement('div');
    panel.className = 'ai-reply-panel';
    panel.innerHTML = loadingHTML();
    article.appendChild(panel);

    settings = await getSettings();

    const result = await new Promise(resolve => {
      chrome.runtime.sendMessage({
        type: 'GENERATE_REPLIES',
        payload: {
          tweetText: data.text,
          tweetAuthor: data.author,
          threadContext: data.context,
          userProfile: settings.userProfile || {},
          modelName: settings.modelName,
          apiEndpoint: settings.apiEndpoint
        }
      }, res => {
        if (chrome.runtime.lastError) {
          console.warn('[AI Assistant] GENERATE_REPLIES failed:', chrome.runtime.lastError.message);
          resolve({ error: 'Extension background not ready; try again' });
        } else {
          resolve(res);
        }
      });
    });

    if (result.error) panel.innerHTML = errorHTML(result.error);
    else { panel.innerHTML = repliesHTML(result.replies); attachReplyHandlers(panel, article); }
  }

  // ─── Tweet Data ───────────────────────────────────────────────────────────

  function extractTweetData(article) {
    try {
      const textEl = article.querySelector('[data-testid="tweetText"]');
      const text = textEl ? textEl.innerText.trim() : '';
      const authorEl = article.querySelector('[data-testid="User-Name"] a[href*="/"]');
      const author = authorEl
        ? authorEl.getAttribute('href').replace('/', '').split('/')[0]
        : 'unknown';

      const context = [];
      let cur = article.parentElement;
      let depth = 0;
      while (cur && depth < 5) {
        const parent = cur.closest('article[data-testid="tweet"]');
        if (parent && parent !== article) {
          const pt = parent.querySelector('[data-testid="tweetText"]');
          const pa = parent.querySelector('[data-testid="User-Name"] a[href*="/"]');
          if (pt) context.unshift({ text: pt.innerText.trim(), author: pa ? pa.getAttribute('href').replace('/', '').split('/')[0] : 'unknown' });
          depth++;
        }
        cur = cur.parentElement;
      }
      return { text, author, context };
    } catch { return { text: '', author: 'unknown', context: [] }; }
  }

  // ─── Panel HTML ───────────────────────────────────────────────────────────

  function loadingHTML() {
    return `<div class="ai-panel-header"><span class="ai-panel-title"><svg viewBox="0 0 24 24" fill="none" class="ai-header-icon"><path d="M12 2L13.5 8.5L20 10L13.5 11.5L12 18L10.5 11.5L4 10L10.5 8.5L12 2Z" fill="currentColor"/></svg>AI Reply Assistant</span></div>
    <div class="ai-loading"><div class="ai-spinner"><div class="spinner-ring"></div><div class="spinner-ring"></div><div class="spinner-ring"></div></div>
    <div class="ai-loading-steps"><div class="step active">📖 Reading context...</div><div class="step">🧠 Generating replies...</div><div class="step">✨ Matching your style...</div></div></div>`;
  }

  function errorHTML(msg) {
    return `<div class="ai-panel-header"><span class="ai-panel-title">Error</span><button class="ai-close-btn" onclick="this.closest('.ai-reply-panel').remove()">✕</button></div>
    <div class="ai-error"><span>⚠️ ${escapeHTML(msg)}</span>
      <p>Make sure a local model is running (<code>ollama serve</code>) and that the model name in the popup matches.</p>
    </div>`;
  }

  function repliesHTML(data) {
    if (!data?.replies?.length) return errorHTML('No replies generated. Try again.');
    const domainBadge = data.tweet_domain ? `<span class="ai-domain-badge">${data.tweet_domain}</span>` : '';
    const summary = data.tweet_summary ? `<div class="ai-tweet-summary">${escapeHTML(data.tweet_summary)}</div>` : '';
    const cards = data.replies.map(r => `
      <div class="ai-reply-card">
        <div class="ai-reply-card-header">
          <span class="ai-reply-label">${escapeHTML(r.label || r.type)}</span>
          <button class="ai-use-btn" data-reply-text="${escapeAttr(r.text)}">Use Reply</button>
        </div>
        <div class="ai-reply-text">${escapeHTML(r.text)}</div>
        <div class="ai-reply-rationale">${escapeHTML(r.rationale || '')}</div>
      </div>`).join('');
    return `<div class="ai-panel-header"><div class="ai-panel-title-row"><span class="ai-panel-title"><svg viewBox="0 0 24 24" fill="none" class="ai-header-icon"><path d="M12 2L13.5 8.5L20 10L13.5 11.5L12 18L10.5 11.5L4 10L10.5 8.5L12 2Z" fill="currentColor"/></svg>3 Reply Options</span>${domainBadge}</div>${summary}<button class="ai-close-btn" onclick="this.closest('.ai-reply-panel').remove()">✕</button></div>
    <div class="ai-replies-list">${cards}</div><div class="ai-panel-footer">Suggestions only — you edit & send</div>`;
  }

  function attachReplyHandlers(panel, article) {
    panel.querySelectorAll('.ai-use-btn').forEach(btn => {
      btn.addEventListener('click', e => {
        e.stopPropagation();
        const text = btn.getAttribute('data-reply-text');
        const replyBtn = article.querySelector('[data-testid="reply"]');
        if (replyBtn) {
          replyBtn.click();
          setTimeout(() => {
            const box = document.querySelector('[data-testid="tweetTextarea_0"]');
            if (box) { box.focus(); document.execCommand('insertText', false, text); }
          }, 500);
        }
        panel.remove();
      });
    });
  }

  // ─── Utils ────────────────────────────────────────────────────────────────

  function escapeHTML(s) {
    if (!s) return '';
    return s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#039;');
  }
  function escapeAttr(s) { return (s||'').replace(/"/g,'&quot;').replace(/'/g,'&#039;'); }
  function debounce(fn, d) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), d); }; }

  // ─── Bootstrap ────────────────────────────────────────────────────────────

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  let lastUrl = location.href;
  new MutationObserver(() => {
    if (location.href !== lastUrl) { lastUrl = location.href; setTimeout(init, 1000); }
  }).observe(document, { subtree: true, childList: true });

})();
