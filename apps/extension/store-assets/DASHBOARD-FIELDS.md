# Chrome Web Store dashboard — copy-paste field values

Item: **PromptVault** · ID `mmlaimmeaiacamadghimccaegbofchip`
Upload package: `apps/extension/promptvault-extension.zip`

---

## 1 · Store listing → Product details

**Description** (paste into the Description\* box):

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

- **Category\*:** `Productivity` (if your dashboard uses the newer taxonomy, choose **Workflow & Planning**; fallback **Tools**)
- **Language\*:** `English (United States)` (or English (United Kingdom))

---

## 2 · Store listing → Additional fields

- **Official URL:** None (leave as-is)
- **Homepage URL:**
  ```
  https://tech-sumit.github.io/promptvault
  ```
- **Support URL:**
  ```
  https://tech-sumit.github.io/promptvault
  ```
- **Mature content:** OFF

---

## 3 · Privacy → Single purpose

```
PromptVault stores reusable text prompts in the user's own Google Drive and lets the user insert a chosen prompt into the focused text field on any website — via the toolbar popup or a right-click menu. Every feature serves this one purpose: saving prompts and reusing them across web tools.
```

---

## 4 · Privacy → Permission justifications

**contextMenus justification\***
```
Adds two right-click items: "Inject prompt" (insert a saved prompt into the focused field) and "Save selection to PromptVault" (save highlighted text as a new prompt).
```

**storage justification\***
```
Caches the user's prompt library locally (chrome.storage.local) so it loads instantly and works offline between sessions.
```

**clipboardWrite justification\***
```
When the user injects a prompt but no editable field is focused, the prompt is copied to the clipboard as a fallback so they can paste it manually.
```

**identity justification\***
```
Used with chrome.identity.launchWebAuthFlow so the user can sign in to their own Google account and authorize access to their Google Drive, where their prompts are stored. The extension never sees the user's password.
```

**alarms justification\***
```
Schedules a periodic background sync (chrome.alarms) to reconcile the local prompt cache with the user's Google Drive so changes propagate across devices.
```

**Host permission justification\***
```
The core feature inserts a user-selected prompt into the focused text field on whatever website the user is currently on (Claude, ChatGPT, Gemini, or any form), which requires a content script that can run on all sites. It only writes the chosen prompt's text into the active field — it never reads, collects, or transmits page content. The googleapis.com and accounts.google.com hosts are used solely to call the Google Drive API and Google sign-in.
```

**Are you using remote code?** → select **"No, I am not using remote code"**
(Change it from "Yes". All JS is bundled in the package; no external scripts, no eval. This removes the extra Justification box.)

> The yellow "host permission may require in-depth review" banner is expected (the `<all_urls>` access) — the host justification above addresses it. Nothing to change.

---

## 5 · Privacy → Data usage

**What user data do you collect?** — tick ONLY:
- [x] Authentication information
- [ ] (leave all others unchecked)

> You operate no server and receive nothing; prompts/media go only to the user's own Google Drive. Authentication information (the OAuth token + email) is the one data type handled. Optional: if a reviewer asks, you may additionally tick "Personal communications" for the prompt text.

**I certify that the following disclosures are true** — tick ALL THREE:
- [x] I do not sell or transfer user data to third parties, apart from the approved use cases
- [x] I do not use or transfer user data for purposes that are unrelated to my item's single purpose
- [x] I do not use or transfer user data to determine creditworthiness or for lending purposes

**Privacy policy URL\***
```
https://tech-sumit.github.io/promptvault/privacy
```

---

## 6 · Before submitting

- **Store listing → Graphics:** upload the 1280×800 screenshots + 128×128 icon. Optional: 440×280 small promo tile, 1400×560 marquee (in `store-assets/`).
- **Account tab:** verify a contact email (required to publish).
- **Save draft → Submit for review.**

No separate OAuth verification is needed — scopes (`drive.file`, `userinfo.email`) are non-sensitive.
