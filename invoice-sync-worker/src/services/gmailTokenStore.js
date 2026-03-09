import { tryDownloadJson, uploadJson } from './storageService.js';

const TOKENS_PATH = 'system/gmail_tokens.json';

async function loadTokenData() {
  return (await tryDownloadJson(TOKENS_PATH, { accounts: [] })) || { accounts: [] };
}

export async function listGmailAccounts() {
  const data = await loadTokenData();
  return data.accounts || [];
}

export async function saveGmailAccount(account) {
  const data = await loadTokenData();
  const accounts = data.accounts || [];
  const next = accounts.filter((item) => item.email !== account.email);
  next.push({
    ...account,
    updatedAt: new Date().toISOString(),
  });

  await uploadJson(TOKENS_PATH, { accounts: next });
  return next;
}

export async function removeGmailAccount(email) {
  const data = await loadTokenData();
  const next = (data.accounts || []).filter((item) => item.email !== email);
  await uploadJson(TOKENS_PATH, { accounts: next });
  return next;
}
