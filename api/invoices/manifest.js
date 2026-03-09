import { config } from '../../invoice-sync-worker/src/config.js';
import { getDefaultPeriod, isValidPeriod } from '../../invoice-sync-worker/src/utils/period.js';
import { tryDownloadJson } from '../../invoice-sync-worker/src/services/storageService.js';

export default async function handler(req, res) {
  try {
    const period = req.query.period || getDefaultPeriod();
    if (!isValidPeriod(period)) {
      return res.status(400).json({ error: 'Invalid period. Expected YYYY-MM.' });
    }

    const manifestPath = `${config.manifestPrefix}/${period}.json`;
    const manifest = await tryDownloadJson(manifestPath, null);

    if (!manifest) {
      return res.status(404).json({ error: 'Manifest not found for period', period });
    }

    return res.status(200).json(manifest);
  } catch (error) {
    return res.status(error?.statusCode || 500).json({ error: error?.message || 'Manifest fetch failed' });
  }
}
