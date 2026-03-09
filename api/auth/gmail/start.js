import { getOAuthStartUrl } from '../../../invoice-sync-worker/src/services/gmailService.js';
import { okJson, failJson } from '../../_response.js';

export default async function handler(req, res) {
  try {
    const redirectTo = req.query.redirectTo;
    const url = getOAuthStartUrl(redirectTo);
    return okJson(res, 200, { url });
  } catch (error) {
    return failJson(res, error);
  }
}
