import { getDefaultPeriod, isValidPeriod } from '../../invoice-sync-worker/src/utils/period.js';
import { getPeriodStatus } from '../../invoice-sync-worker/src/services/syncStatusService.js';
import { tryDownloadJson } from '../../invoice-sync-worker/src/services/storageService.js';
import { config } from '../../invoice-sync-worker/src/config.js';
import { okJson, failJson } from '../_response.js';

export default async function handler(req, res) {
  try {
    const period = req.query.period || getDefaultPeriod();
    if (!isValidPeriod(period)) {
      return res.status(400).json({ error: 'Invalid period. Expected YYYY-MM.' });
    }

    const memoryStatus = getPeriodStatus(period);
    if (memoryStatus?.state && memoryStatus.state !== 'idle') {
      return okJson(res, 200, memoryStatus);
    }

    const manifest = await tryDownloadJson(`${config.manifestPrefix}/${period}.json`, null);
    if (!manifest) {
      return okJson(res, 200, {
        period,
        state: 'idle',
        updatedAt: new Date().toISOString(),
      });
    }

    return okJson(res, 200, {
      period,
      state: 'completed',
      updatedAt: manifest.generatedAt,
      runSummary: manifest.runSummary,
      manifestPath: `${config.manifestPrefix}/${period}.json`,
    });
  } catch (error) {
    return failJson(res, error);
  }
}
