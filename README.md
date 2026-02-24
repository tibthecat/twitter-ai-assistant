# ✦ Twitter AI Reply Assistant

Chrome extension that injects AI-powered reply suggestions directly into Twitter/X — in your style.

**Stack**: Chrome Extension (MV3) + Anthropic Claude API

---

## Features

- **"AI Reply" button** on every tweet (hover to reveal)
- **3-agent pipeline**: Context Reader → Style Matcher → Tone Picker
- **3 reply strategies per tweet**: Insight / Engage / Relate
- **Domain detection**: Knows if tweet is blockchain/AI/graphics/dev
- **Thread awareness**: Reads parent tweets for context
- **1-click insert** into Twitter's reply box
- **Fully customizable** style profile (your expertise, tone, avoids)
- **Suggestions only** — you always review & send

---

## Setup

### 1. Load the extension in Chrome

1. Open `chrome://extensions/`
2. Enable **Developer Mode** (top right toggle)
3. Click **"Load unpacked"**
4. Select this folder (`twitter-assistant/`)

### 2. Get your Anthropic API key

1. Go to [console.anthropic.com](https://console.anthropic.com)
2. Create an API key
3. Copy it (starts with `sk-ant-...`)

### 3. Configure the extension

1. Click the extension icon in Chrome toolbar
2. **Config tab** → paste your API key → Save & Activate
3. **Profile tab** → fill in your expertise, style, tone → Save
4. Refresh Twitter/X

---

## Usage

1. Go to Twitter/X
2. Hover any tweet → you'll see the **"✦ AI Reply"** button in the action bar
3. Click it → panel opens with 3 reply options
4. Read the suggestions + rationale
5. Click **"Use Reply"** on your favorite
6. Edit as needed → send

---

## Profile Configuration

Fill in the **Profile** tab to make replies sound like you:

| Field | Example |
|-------|---------|
| Expertise | `Blockchain/Solidity security, AI/ML, 3D rendering & graphics engineering` |
| Style | `Technical and concise. Builder mindset. Direct. Learning in public.` |
| Avoid | `buzzwords, excessive hype, generic takes, sycophantic openers` |
| Twitter persona | `Building at the intersection of Blockchain × AI × Graphics` |

---

## Architecture

```
manifest.json           Extension config (MV3)
popup.html + popup.js   Settings UI
src/
  content.js            Injected into Twitter — UI + tweet extraction
  styles.css            Injected styles (dark, indigo)
  background.js         Service worker — handles Anthropic API calls
```

**Why background.js handles API calls?**
Content scripts can't directly call external APIs due to CORS. The background service worker acts as a proxy — it receives messages from the content script, calls Anthropic, returns results.

---

## The 3-Agent System

1. **Context Reader** — Extracts tweet text, author, thread context (parent tweets on detail pages)
2. **Style Matcher** — Builds system prompt from your profile, sends to Claude
3. **Tone Picker** — Generates 3 distinct reply strategies:
   - `💡 Insight` — Technical insight or contrarian take
   - `🎯 Engage` — Sharp question that extends conversation
   - `🔗 Relate` — Connects to your own experience/projects

---

## Customization

**Change the AI model** in `src/background.js`:
```js
model: 'claude-opus-4-6',  // most capable
// or
model: 'claude-haiku-4-5-20251001',  // faster & cheaper
```

**Adjust reply length** in `src/background.js` → `max_tokens`

**Modify reply strategies** in `buildSystemPrompt()` in `src/background.js`

---

## Roadmap

- [ ] Trend detector sidebar (scan your feed for emerging topics)
- [ ] Thread writer (generate full threads from a topic)
- [ ] Tweet scheduler (draft + save for later)
- [ ] Style analyzer (learn from your existing tweets automatically)
- [ ] Engagement tracker (see which reply types get most traction)

---

## Privacy

- Your API key is stored in `chrome.storage.sync` (local, synced to your Chrome profile)
- Tweets are only sent to Anthropic's API when you click "AI Reply"
- Nothing is stored on any server

---

Built as part of Side-Business Program — Blockchain × AI × Graphics stack.
