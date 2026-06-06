import { createVault } from '@promptvault/core';
import { GisAuthProvider } from './auth.js';
import { IdbCache } from './cache.js';

export function getVault() {
  return createVault({ auth: new GisAuthProvider(), cache: new IdbCache() });
}
