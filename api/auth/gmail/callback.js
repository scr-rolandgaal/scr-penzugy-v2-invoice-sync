import { exchangeOAuthCode } from '../../../invoice-sync-worker/src/services/gmailService.js';
import { consumeOAuthState } from '../../../invoice-sync-worker/src/services/oauthStateService.js';
import { config } from '../../../invoice-sync-worker/src/config.js';

export default async function handler(req, res) {
  try {
    const code = req.query.code;
    const state = req.query.state;

    if (!code || !state) {
      return res.status(400).send('Missing code or state');
    }

    const statePayload = consumeOAuthState(String(state));
    if (!statePayload) {
      return res.status(400).send('OAuth state expired or invalid. Start the login flow again.');
    }

    const account = await exchangeOAuthCode(String(code));
    const redirectTarget = String(statePayload.redirectTo || config.appBaseUrl);
    const url = new URL(redirectTarget);
    url.searchParams.set('gmail_connected', account.email);

    return res.redirect(url.toString());
  } catch (error) {
    return res.status(error?.statusCode || 500).send(error?.message || 'OAuth callback failed');
  }
}
