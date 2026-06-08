# Chrome Web Store submission — PromptVault

Everything you need to fill the CWS dashboard. The upload artifact is
`apps/extension/promptvault-extension.zip` (built from `dist/`).

---

## Item basics

- **Name:** PromptVault
- **Version:** 1.0.0 (from `manifest.json`)
- **Category:** Productivity
- **Language:** English (United Kingdom) / English

## Short description (≤ 132 chars)

```
Save reusable AI prompts in your own Google Drive and inject them into Claude, ChatGPT, Gemini, or any text field.
```

## Detailed description

```
PromptVault is a clipboard manager built for AI prompts. Save the instructions you retype every day — prefaces, guardrails, personas, personal context, snippets — and drop any of them into Claude, ChatGPT, Gemini, or any text field on the web with a click or a right-click.

WHY PROMPTVAULT
• Your library, your storage. Prompts live in YOUR Google Drive (in a single PromptVault folder), not on our servers — because we don't run any.
• Works everywhere you type. Inject a saved prompt at the cursor in any website's text box, or capture selected text into your library.
• Organised. Categories, tags, and instant search.
• Private. No accounts to create with us, no analytics, no telemetry, no ads.
• Free forever. It uses storage you already own.

HOW IT WORKS
1. Install and open the setup page.
2. Connect your Google account (least-privilege access — PromptVault can only see the files it creates).
3. Save prompts, then right-click or use the toolbar popup to inject them anywhere.

The companion web app at https://tech-sumit.github.io/promptvault manages the same library from any browser.

PromptVault requests only the drive.file and email scopes, and its use of Google user data follows the Google API Services User Data Policy, including the Limited Use requirements.
```

## Privacy policy URL (required)

```
https://tech-sumit.github.io/promptvault/privacy
```

## Homepage / support URL

```
https://tech-sumit.github.io/promptvault
```

---

## Single purpose (required field)

```
PromptVault stores reusable text prompts in the user's own Google Drive and inserts a chosen prompt into the focused text field on any website.
```

## Permission justifications (paste one per permission)

| Permission | Justification |
|---|---|
| `storage` | Caches the user's prompt library locally for fast, offline access between sessions. |
| `identity` | Lets the user sign in to their own Google account so prompts can be stored in their Google Drive. Uses `chrome.identity.launchWebAuthFlow`; no credentials are seen by the extension. |
| `contextMenus` | Adds the right-click items "Inject prompt" and "Save selection to PromptVault". |
| `clipboardWrite` | Copies a prompt to the clipboard as a fallback when no editable field is focused at injection time. |
| `clipboardRead` | After copying a saved item to the clipboard, the extension calls `execCommand('paste')` to drop it directly into the focused field, so images/text appear without a manual ⌘/Ctrl+V. It only pastes what PromptVault just copied; it never reads or transmits the user's existing clipboard contents. |
| `alarms` | Schedules a periodic background sync of the prompt library with the user's Google Drive. |
| **Host permission `<all_urls>`** | The core feature inserts a user-selected prompt into the focused text field on whatever site the user is on. A content script must be able to run on all sites to do this. The content script only writes the chosen prompt's text into a field — it never reads or transmits page content. |
| Host `https://www.googleapis.com/*` | Calls the Google Drive API to read/write the user's PromptVault folder and `vault.json`. |
| Host `https://accounts.google.com/*` | Google sign-in / OAuth flow. |

**Are you using remote code?** No. All JavaScript is bundled in the package; the extension loads no external scripts. (Authentication uses Chrome's built-in `chrome.identity` API.)

---

## Privacy practices / data usage (the certification form)

PromptVault transmits data only between the user's browser and the user's own Google account; **the developer operates no server and collects nothing**. Recommended answers:

- **Data handled:** *Authentication information* (an OAuth token + the account email, kept on-device / used only to access the user's own Drive). Prompts are user-authored text stored in the user's own Drive. No other categories (no location, financial, health, web history, etc.).
- **Sold to third parties?** No.
- Tick all three required certifications:
  - ☑ I do not sell or transfer user data to third parties outside the approved use cases.
  - ☑ I do not use or transfer user data for purposes unrelated to my item's single purpose.
  - ☑ I do not use or transfer user data to determine creditworthiness or for lending.

> Note: "collect" on this form means transmitting data off the device to the developer or third parties. PromptVault does neither — data goes only to the user's own Google Drive. If the form requires you to declare data that *leaves the device at all*, declare **Authentication information** and **Personal communications** (the prompt text), and rely on the certifications above.

---

## Graphics

Required:
- **Store icon 128×128** — `dist/icon128.png` (included).
- **At least 1 screenshot** — 1280×800 or 640×400, PNG/JPEG (up to 5).

Optional:
- Small promo tile 440×280; Marquee 1400×560.

### Screenshots to capture (load the unpacked extension first — see below)
1. The toolbar **popup** showing a few saved prompts (Inject / Copy buttons).
2. The **dashboard** with the card grid, category chips, and the Drive panel showing "Connected".
3. The **onboarding** page (the guided Google setup).
4. (Nice) An **inject in action** on the ChatGPT/Claude composer with a prompt dropped in.

Capture at a 1280×800 window. On macOS: Shift-Cmd-4 then Space to grab a window, or set the Chrome window to 1280×800.

---

## Pre-submission checklist

1. Build a fresh package: `npm -w apps/extension run package` → produces `apps/extension/promptvault-extension.zip`.
2. Smoke-test locally: `chrome://extensions` → Developer mode → **Load unpacked** → select `apps/extension/dist/` → no errors; complete onboarding; inject a prompt into a textarea.
3. Register/long in to the **Chrome Web Store Developer Dashboard** (one-time US$5 registration if you haven't).
4. **Add new item** → upload `promptvault-extension.zip`.
5. Fill **Store listing** (name, descriptions, category, language, screenshots, icon).
6. Fill **Privacy** tab: single purpose, each permission justification, "remote code: No", privacy policy URL, and the data-use certifications above.
7. **Account** tab: verify a contact email (required before publishing).
8. Submit for review. First reviews typically take a few days. Because scopes are non-sensitive (`drive.file` + `email`), no separate OAuth verification is required.

## After publishing
- Put the published Web Store URL into `apps/web/src/config.js` (`EXTENSION_URL`) and the landing CTA so the website links to it.
