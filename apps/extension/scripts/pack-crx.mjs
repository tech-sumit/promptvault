// Pack the built extension into a signed CRX3.
//
// Usage: node scripts/pack-crx.mjs <key.pem> <out.crx> [distDir=dist]
//
// The CRX is signed with YOUR private key, and the extension ID is derived from
// that key — it will NOT match the Chrome Web Store ID (Google holds the store
// key). So we strip the store `key` from the manifest in the CRX copy; otherwise
// Chrome refuses to load it on a key mismatch. The resulting CRX ID is printed.
import crx3 from 'crx3';
import { createHash, createPublicKey, createPrivateKey } from 'node:crypto';
import { readFileSync, writeFileSync, mkdtempSync, cpSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const keyPath = process.argv[2];
const outCrx = process.argv[3] || 'promptvault.crx';
const distDir = process.argv[4] || join(new URL('.', import.meta.url).pathname, '..', 'dist');

if (!keyPath || !existsSync(keyPath)) {
  console.error('Private key not found. Usage: node scripts/pack-crx.mjs <key.pem> <out.crx> [distDir]');
  process.exit(1);
}
if (!existsSync(join(distDir, 'manifest.json'))) {
  console.error(`No manifest.json in ${distDir} — run the build first.`);
  process.exit(1);
}

// Copy dist and drop the store `key` so the CRX ID comes from the signing key.
const tmp = mkdtempSync(join(tmpdir(), 'pv-crx-'));
cpSync(distDir, tmp, { recursive: true });
const mfPath = join(tmp, 'manifest.json');
const mf = JSON.parse(readFileSync(mfPath, 'utf8'));
delete mf.key;
writeFileSync(mfPath, JSON.stringify(mf, null, 2));

await crx3([mfPath], { keyPath, crxPath: outCrx });

// Derive and report the CRX extension ID from the signing key's public part.
const der = createPublicKey(createPrivateKey(readFileSync(keyPath))).export({ type: 'spki', format: 'der' });
const digest = createHash('sha256').update(der).digest();
let id = '';
for (let i = 0; i < 16; i++) id += String.fromCharCode(97 + (digest[i] >> 4)) + String.fromCharCode(97 + (digest[i] & 0xf));

console.log(`CRX written: ${outCrx}`);
console.log(`CRX extension ID: ${id}`);
console.log(`CRX redirect URI: https://${id}.chromiumapp.org/`);
