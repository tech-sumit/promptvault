# Deploying PromptVault Web

This is a static site (marketing landing at `/`, portal at `/app`). No backend.

## One-time setup (owner)

1. **Google Cloud / OAuth**
   - Create a Google Cloud project; enable the **Google Drive API**.
   - APIs & Services → Credentials → Create **OAuth client ID** → **Web application**.
   - Authorized JavaScript origins: your deploy origin (e.g. `https://promptvault.web.app`) **and** `http://localhost:5173` for local dev.
   - OAuth consent screen: scopes are `drive.file` + `userinfo.email` (non-sensitive — no verification needed). Keep in "testing" with yourself as a test user, or publish.
   - Copy the **Client ID** into `src/config.js` (`CLIENT_ID`). It is public, not a secret.

2. **Firebase Hosting**
   - `npm i -g firebase-tools`
   - `firebase login`
   - Put your Firebase project id in `.firebaserc` (`default`).

## Build & deploy

```bash
npm -w apps/web run build       # outputs apps/web/dist/
cd apps/web && firebase deploy  # or: firebase deploy --only hosting
```

## Local dev

```bash
npm -w apps/web run dev         # http://localhost:5173 (landing) and /app (portal)
```
