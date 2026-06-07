# Deploying PromptVault Web

This is a static site (marketing landing at `/`, portal at `/app`). No backend.

## One-time setup (owner)

1. **Google Cloud / OAuth**
   - Create a Google Cloud project; enable the **Google Drive API**.
   - APIs & Services → Credentials → Create **OAuth client ID** → **Web application**.
   - Authorized JavaScript origins: your deploy origin (e.g. `https://promptvault.web.app`) **and** `http://localhost:5173` for local dev.
   - OAuth consent screen: scopes are `drive.file` + `userinfo.email` (non-sensitive — no verification needed). Keep in "testing" with yourself as a test user, or publish.
   - Provide the **Client ID** via the `VITE_GOOGLE_CLIENT_ID` build env var (CI uses the `GOOGLE_CLIENT_ID` repo variable), or hardcode it as the fallback in `src/config.js`. It is public, not a secret.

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

## CI/CD — auto-deploy on push to `main`

`.github/workflows/deploy-web.yml` tests core + web, builds `apps/web`, and deploys to
Firebase Hosting (live channel) whenever `apps/web/**`, `packages/core/**`, or the lockfile
changes on `main` (also runnable via "Run workflow"). Configure these in the GitHub repo
(**Settings → Secrets and variables → Actions**). **Step-by-step instructions for
obtaining each value are in [SETUP-SECRETS.md](./SETUP-SECRETS.md).**

| Kind | Name | Value |
|---|---|---|
| Secret | `FIREBASE_SERVICE_ACCOUNT` | A GCP **service account JSON** with the *Firebase Hosting Admin* role. In the Firebase console: Project settings → Service accounts → Generate new private key; paste the whole JSON. |
| Variable | `FIREBASE_PROJECT_ID` | Your Firebase project id (e.g. `promptvault-app`). |
| Variable | `GOOGLE_CLIENT_ID` | Your public OAuth Web Client ID. Injected at build time as `VITE_GOOGLE_CLIENT_ID`. |

Notes:
- `GITHUB_TOKEN` is provided automatically; no setup needed.
- The deploy uses `entryPoint: apps/web`, so it reads `apps/web/firebase.json` (which serves
  `dist/`). The workflow builds first, then the action deploys the prebuilt `dist/`.
- Add your deployed origin (and `http://localhost:5173`) to the OAuth client's
  **Authorized JavaScript origins**, or sign-in will be blocked by Google.
