// Background service worker
// Routes requests to a local LLM served by ollama instead of Anthropic.
// Content script asks for replies; the worker formats prompts and forwards
// them to http://localhost:11434 (default ollama HTTP server). This keeps
// the extension simple and removes the need for an external API key.

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.type === 'GENERATE_REPLIES') {
    handleGenerateReplies(request.payload).then(sendResponse);
    return true; // Keep message channel open for async
  }
  if (request.type === 'GET_SETTINGS') {
    // include apiEndpoint so popup can populate the field
    chrome.storage.sync.get(['modelName', 'apiEndpoint', 'userProfile', 'customStyle', 'highlightSettings'], sendResponse);
    return true;
  }
  if (request.type === 'SAVE_SETTINGS') {
    chrome.storage.sync.set(request.payload, () => sendResponse({ success: true }));
    return true;
  }
  if (request.type === 'FETCH_MODELS') {
    handleFetchModels(request.payload).then(sendResponse);
    return true;
  }
});

async function handleGenerateReplies({ tweetText, tweetAuthor, threadContext, userProfile, modelName, apiEndpoint }) {
  try {
    const systemPrompt = buildSystemPrompt(userProfile);
    const userPrompt = buildUserPrompt(tweetText, tweetAuthor, threadContext);

    // if the user left the model name blank, we should not force a specific
    // model; let the server default to whatever it has loaded. previously we
    // hard-coded 'llama2' which would fail when that model wasn't available.
    const hasModel = modelName && modelName.trim().length > 0;
    const model = hasModel ? modelName : undefined;

    // allow host/port overrides via settings; fall back to localhost
    const endpoint = (apiEndpoint || 'http://localhost:11434').replace(/\/+$/, '');
    const url = `${endpoint}/v1/chat/completions`;

    console.debug('[AI Assistant] sending request to', url, 'model', model || '<server default>');

    const payload = {
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt }
      ],
      max_tokens: 1024
    };
    if (model) payload.model = model;

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(payload)
    });

    if (!response.ok) {
      const errText = await response.text();
      if (response.status === 403) {
        // model not found or unauthorized; fetch list for debugging
        const listResp = await handleFetchModels({ apiEndpoint });
        const available = Array.isArray(listResp.models)
          ? listResp.models.map(m => m.name).join(', ')
          : 'unknown';
        return {
          error: `Model not found (HTTP 403). Available models: ${available}`
        };
      }
      return { error: `local model error (${response.status}): ${errText}` };
    }

    const data = await response.json();
    // OE API returns choices array similar to OpenAI
    const text = data?.choices?.[0]?.message?.content || '';

    const replies = parseReplies(text);
    return { replies };
  } catch (err) {
    // network errors during fetch typically mean the local ollama server is
    // unreachable. inform the user accordingly rather than just passing along
    // "Failed to fetch" which is confusing.
    if (err && err.message && err.message.toLowerCase().includes('failed to fetch')) {
      return {
        error: 'Unable to contact local model. Is `ollama serve` running and is the model name correct?'
      };
    }
    return { error: err.message };
  }
}

async function handleFetchModels({ apiEndpoint }) {
  try {
    const endpoint = (apiEndpoint || 'http://localhost:11434').replace(/\/+$/, '');
    const url = `${endpoint}/api/tags`;
    const response = await fetch(url);
    if (!response.ok) {
      return { error: `HTTP ${response.status}` };
    }
    const data = await response.json();
    return { models: data.models || [] };
  } catch (err) {
    return { error: err.message };
  }
}

function buildSystemPrompt(userProfile) {
  // prompt text remains the same, independent of backend
  const defaults = {
    name: 'a dev',
    expertise: 'Blockchain/Solidity security, AI/ML applications, 3D rendering & graphics engineering',
    style: 'technical, concise, builder mindset',
    tone: 'direct and insightful, learning in public, no fluff',
    avoid: 'buzzwords, excessive hype, generic takes, sycophantic openers',
    twitter_persona: 'Building at the intersection of Blockchain × AI × Graphics. Smart Contracts • Diffusion Models • Rendering.'
  };

  const profile = { ...defaults, ...userProfile };

  return `You are a Twitter reply assistant for ${profile.name}.

THEIR EXPERTISE: ${profile.expertise}
THEIR TWITTER BIO: "${profile.twitter_persona}"
THEIR STYLE: ${profile.style}
THEIR TONE: ${profile.tone}
AVOID: ${profile.avoid}

Your job: Generate 3 distinct reply options for a tweet. Each reply should:
- Sound authentically like them (not like AI)
- Add genuine value or insight, not just agree
- Be between 1-3 sentences (Twitter-appropriate)
- Reflect their builder/learner mindset when relevant
- Connect their expertise naturally when it makes sense (don't force it)

REPLY STRATEGIES (one per reply):
1. INSIGHT: Share a specific technical insight, observation, or contrarian take
2. ENGAGE: Ask a sharp question or extend the conversation
3. RELATE: Connect it to their own experience/projects/domain

Respond ONLY with valid JSON in this exact format:
{
  "replies": [
    {
      "type": "insight",
      "label": "💡 Insight",
      "text": "...",
      "rationale": "Why this reply works"
    },
    {
      "type": "engage",
      "label": "🎯 Engage",
      "text": "...",
      "rationale": "Why this reply works"
    },
    {
      "type": "relate",
      "label": "🔗 Relate",
      "text": "...",
      "rationale": "Why this reply works"
    }
  ],
  "tweet_domain": "blockchain|ai|graphics|dev|other",
  "tweet_summary": "One sentence summary of what the tweet is about"
}`;
}

function buildUserPrompt(tweetText, tweetAuthor, threadContext) {
  let prompt = `Generate 3 reply options for this tweet:\n\n`;
  prompt += `Author: @${tweetAuthor}\n`;
  prompt += `Tweet: "${tweetText}"\n`;

  if (threadContext && threadContext.length > 0) {
    prompt += `\nThread context (parent tweets):\n`;
    threadContext.forEach((t, i) => {
      prompt += `[${i + 1}] @${t.author}: "${t.text}"\n`;
    });
  }

  return prompt;
}

function parseReplies(text) {
  try {
    // Strip markdown code blocks if present
    const clean = text.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
    return JSON.parse(clean);
  } catch {
    // Fallback: return error structure
    return {
      replies: [],
      error: 'Failed to parse AI response',
      raw: text
    };
  }
}
