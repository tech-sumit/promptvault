## What
<!-- What does this change? -->

## Why
<!-- The motivation / issue it addresses. -->

## How tested
<!-- How you verified it. -->
- [ ] `npm -w packages/core run test` / `apps/extension` / `apps/web` pass
- [ ] `node --check` on changed `.js`
- [ ] Loaded unpacked in Chrome with no console/manifest errors (if extension)

## Ground rules
- [ ] No backend / server / database added
- [ ] No secrets committed; scopes stay least-privilege (`drive.file` + `userinfo.email`)
- [ ] Untrusted text is escaped before rendering
