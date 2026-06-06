import { createVault } from '@promptvault/core';
import { ChromeAuthProvider } from './auth.js';
import { ChromeStorageCache } from './cache.js';
import { getSettings } from './settings.js';

export async function getVault() {
  const { folderId } = await getSettings();
  return createVault({
    auth: new ChromeAuthProvider(),
    cache: new ChromeStorageCache(),
    folderId: folderId || undefined,
  });
}
