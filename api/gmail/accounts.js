import { listGmailAccounts } from '../../invoice-sync-worker/src/services/gmailTokenStore.js';
import { okJson, failJson } from '../_response.js';

export default async function handler(_req, res) {
  try {
    const accounts = await listGmailAccounts();
    return okJson(res, 200, {
      accounts: accounts.map((acc) => ({
        email: acc.email,
        updatedAt: acc.updatedAt,
        hasRefreshToken: Boolean(acc.tokens?.refresh_token),
      })),
    });
  } catch (error) {
    return failJson(res, error);
  }
}
