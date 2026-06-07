# Getting the CI deploy values

The deploy workflow (`.github/workflows/deploy-web.yml`) needs three values:

| GitHub setting | Name | What it is |
|---|---|---|
| Variable | `GOOGLE_CLIENT_ID` | Public OAuth Web Client ID (sign-in) |
| Variable | `FIREBASE_PROJECT_ID` | Your Firebase/GCP project id |
| Secret | `FIREBASE_SERVICE_ACCOUNT` | Service-account JSON that lets CI deploy Hosting |

Do them in this order — step 2 (Firebase project) gives you the hosting URL you need to finish step 1, and step 3 reuses the same project.

---

## 1. `GOOGLE_CLIENT_ID` — OAuth Web Client ID

1. Go to **https://console.cloud.google.com** and create a project (top bar → project dropdown → New project), e.g. `promptvault`. Select it.
2. **Enable the Drive API:** left menu → **APIs & Services → Library** → search **"Google Drive API"** → **Enable**.
3. **OAuth consent screen:** APIs & Services → **OAuth consent screen**:
   - User type: **External** → Create.
   - App name: `PromptVault`; user support email: your email; developer contact: your email → Save and continue.
   - Scopes: you can skip adding scopes here (the app requests `drive.file` + `userinfo.email` at runtime). Both are **non-sensitive**, so no Google verification is required.
   - Test users: add your own Google account if you leave the app in "Testing". (Or click **Publish app** later — fine for these scopes.)
4. **Create the client id:** APIs & Services → **Credentials** → **Create credentials → OAuth client ID**:
   - Application type: **Web application**.
   - Name: `PromptVault Web`.
   - **Authorized JavaScript origins** → Add URI, add each of these (you'll know the first two after step 2 — they use your project id):
     - `https://<PROJECT_ID>.web.app`
     - `https://<PROJECT_ID>.firebaseapp.com`
     - `http://localhost:5173` (local dev)
     - your custom domain too, if you set one up later
   - (Authorized redirect URIs are **not** needed — Google Identity Services uses the JS origins.)
   - **Create** → a dialog shows your **Client ID** like `1234567890-abc123.apps.googleusercontent.com`. Copy it. **That is `GOOGLE_CLIENT_ID`.** (It's public, not a secret.)

> If sign-in later fails with `redirect_uri_mismatch` / `origin not allowed`, the page's origin isn't in the Authorized JavaScript origins list — add it and wait a minute.

---

## 2. `FIREBASE_PROJECT_ID` + create the Hosting site

1. Go to **https://console.firebase.google.com** → **Add project** → choose **"Add Firebase to an existing Google Cloud project"** and pick the project from step 1 (this keeps OAuth + Hosting in one project). Accept the defaults.
2. **Enable Hosting:** left menu → **Build → Hosting → Get started**. You can click through the wizard's steps (you don't need to run the local commands it shows — CI handles deploys). This provisions your site at `https://<PROJECT_ID>.web.app`.
3. **Find the project id:** Firebase console → ⚙ **Project settings → General** → **Project ID**. **That is `FIREBASE_PROJECT_ID`** (e.g. `promptvault-1a2b3`).
4. Put it in `apps/web/.firebaserc` (replace `REPLACE_WITH_FIREBASE_PROJECT_ID`) so local `firebase deploy` works too:
   ```json
   { "projects": { "default": "<PROJECT_ID>" } }
   ```
5. Go back and make sure `https://<PROJECT_ID>.web.app` and `.firebaseapp.com` are in the OAuth client's Authorized JavaScript origins (step 1.4).

---

## 3. `FIREBASE_SERVICE_ACCOUNT` — deploy credentials (secret)

This is a JSON key for a service account allowed to deploy Hosting.

**Recommended (least privilege) — GCP console:**
1. **https://console.cloud.google.com** → **IAM & Admin → Service Accounts** (same project) → **Create service account**.
2. Name: `github-hosting-deployer` → Create and continue.
3. Grant role: **Firebase Hosting Admin** (`roles/firebasehosting.admin`) → Continue → Done.
4. Open the new service account → **Keys** tab → **Add key → Create new key → JSON** → a `.json` file downloads.
5. Open that file; you'll paste its **entire contents** into the GitHub secret in step 4.

> Simpler alternative: Firebase console → Project settings → **Service accounts** → **Generate new private key**. This works but the key has broader admin rights than Hosting needs.

---

## 4. Put the values into GitHub

### Option A — GitHub web UI
Repo → **Settings → Secrets and variables → Actions**:
- **Variables** tab → **New repository variable**:
  - `GOOGLE_CLIENT_ID` = your client id from step 1
  - `FIREBASE_PROJECT_ID` = your project id from step 2
- **Secrets** tab → **New repository secret**:
  - `FIREBASE_SERVICE_ACCOUNT` = paste the **whole** JSON from step 3

### Option B — `gh` CLI (run from the repo directory)
```bash
gh variable set GOOGLE_CLIENT_ID   --body "1234567890-abc123.apps.googleusercontent.com"
gh variable set FIREBASE_PROJECT_ID --body "promptvault-1a2b3"
gh secret   set FIREBASE_SERVICE_ACCOUNT < /path/to/service-account.json
```

---

## 5. Trigger a deploy

Either push any change under `apps/web/**` to `main`, or run it manually:
```bash
gh workflow run "Deploy web to Firebase Hosting"
gh run watch   # follow it
```
On success your site is live at `https://<PROJECT_ID>.web.app` (landing) and `/app` (portal).

### If the deploy step fails
- **`HTTP 403` / permission denied** → the service account is missing **Firebase Hosting Admin**; add the role (step 3.3) and regenerate/re-paste the key.
- **`Invalid project id`** → `FIREBASE_PROJECT_ID` variable doesn't match an existing Firebase project, or Hosting was never enabled (step 2.2).
- **Sign-in popup blocked / `origin not allowed`** → add the exact deployed origin to the OAuth client's Authorized JavaScript origins (step 1.4).
