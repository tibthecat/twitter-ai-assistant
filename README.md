# ✦ Twitter AI Reply Assistant

Chrome extension that injects AI-powered reply suggestions directly into Twitter/X — in your style.

**Stack**: Chrome Extension (MV3) + local LLM via [ollama](https://ollama.com)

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

### 2. Configure a local model

1. Install [ollama](https://ollama.com) and run `ollama serve` to start a local HTTP server
2. Pull or create a model (e.g. `ollama pull llama2`, `ollama pull gpt4o-mini`)
3. Run the server: `ollama serve` (by default listens on port 11434)
4. In the popup's Config tab, set the **server URL** (e.g. `http://localhost:11434`) and the model name (e.g. `llama2`).
   You can change the host/port if needed (127.0.0.1, custom port). Leave model name blank to use the default.

   > ⚠️ The HTTP API reports the precise model names it knows about; if
   > `ollama ls` shows a `:latest` tag you typically should omit it unless the
   > `/v1/models` endpoint also lists it. The popup now validates the name and
   > will automatically strip a trailing `:latest` when appropriate.

Troubleshooting:
- If you see “Unable to contact local model...” when generating replies, check that `ollama serve` is running and the URL/model name are correct.
- A 403 error indicates the server doesn’t recognise the model name – inspect `/v1/models` or remove any `:latest` suffix.
- **CORS issue** – Ollama blocks requests from Chrome extensions by default. Fix it by setting the allowed origins for Ollama. On Windows run:

    ```powershell
    $env:OLLAMA_ORIGINS='*'
    # then restart ollama (kill from tray or Task Manager and relaunch)
    ```

    To make the variable persistent, run PowerShell as administrator:

    ```powershell
    [System.Environment]::SetEnvironmentVariable("OLLAMA_ORIGINS", "*", "Machine")
    ```

    Verify with `powershell $env:OLLAMA_ORIGINS`.
- You can open the extension’s background worker console (`chrome://extensions` → Inspect Service Worker) to see the endpoint and any network errors.

> No external API key is required; everything runs locally.

### 3. Configure the extension

1. Click the extension icon in Chrome toolbar
2. **Config tab** → enter the local model name and save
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
  background.js         Service worker — proxies prompts to the local ollama HTTP API
```

**Why background.js handles API calls?**
Content scripts can't directly call external APIs due to CORS. The background service worker acts as a proxy — it receives messages from the content script, forwards them to the local ollama server, and returns results.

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
- Tweets are only sent to your local model when you click "AI Reply"
- Nothing is stored on any server

---

Built as part of Side-Business Program — Blockchain × AI × Graphics stack.
