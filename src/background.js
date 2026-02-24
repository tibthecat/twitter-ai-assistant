// Background service worker
// Handles Anthropic API calls (avoids CORS issues from content script)

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.type === 'GENERATE_REPLIES') {
    handleGenerateReplies(request.payload).then(sendResponse);
    return true; // Keep message channel open for async
  }
  if (request.type === 'GET_SETTINGS') {
    chrome.storage.sync.get(['apiKey', 'userProfile', 'customStyle', 'highlightSettings'], sendResponse);
    return true;
  }
  if (request.type === 'SAVE_SETTINGS') {
    chrome.storage.sync.set(request.payload, () => sendResponse({ success: true }));
    return true;
  }
});

async function handleGenerateReplies({ tweetText, tweetAuthor, threadContext, userProfile, apiKey }) {
  try {
    const systemPrompt = buildSystemPrompt(userProfile);
    const userPrompt = buildUserPrompt(tweetText, tweetAuthor, threadContext);

    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01'
      },
      body: JSON.stringify({
        model: 'claude-opus-4-6',
        max_tokens: 1024,
        system: systemPrompt,
        messages: [{ role: 'user', content: userPrompt }]
      })
    });

    if (!response.ok) {
      const err = await response.json();
      return { error: err.error?.message || 'API error' };
    }

    const data = await response.json();
    const text = data.content[0].text;

    // Parse the structured JSON response
    const replies = parseReplies(text);
    return { replies };

  } catch (err) {
    return { error: err.message };
  }
}

function buildSystemPrompt(userProfile) {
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
