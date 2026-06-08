// Shared Google OAuth client for PromptVault. Users sign in with this common
// client — they no longer create their own. This is a *client ID* (public, not
// a secret): it is safe to ship in the extension because the implicit flow
// (response_type=token) never uses a client secret.
//
// Requirement for sign-in to work: this OAuth client's "Authorized redirect
// URIs" must include the chromiumapp.org redirect for every extension ID we
// ship — i.e. `https://<EXTENSION_ID>.chromiumapp.org/`, which is exactly what
// chrome.identity.getRedirectURL() returns. Register the published Web Store
// extension's ID (and any keyed dev build's ID) in Google Cloud Console.
export const DEFAULT_CLIENT_ID =
  '1062541586572-o6okjod3870ca4gphgmhp8ksi0m693gt.apps.googleusercontent.com';
