// PUBLIC OAuth Web Client ID (NOT a secret).
// Set it via the VITE_GOOGLE_CLIENT_ID build-time env var (CI uses the
// GOOGLE_CLIENT_ID repo variable), or hardcode the fallback string below.
// Create at console.cloud.google.com → Credentials → OAuth client ID → Web application.
// Add your deploy origin and http://localhost:5173 to "Authorized JavaScript origins".
export const CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID || '';

export const APP_NAME = 'PromptVault';
export const EXTENSION_URL = ''; // optional Chrome Web Store URL once published
