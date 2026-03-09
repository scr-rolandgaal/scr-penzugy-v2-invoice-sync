import { runInvoiceSync } from '../../invoice-sync-worker/src/jobs/runInvoiceSync.js';
import { getDefaultPeriod, isValidPeriod } from '../../invoice-sync-worker/src/utils/period.js';
import { setPeriodStatus } from '../../invoice-sync-worker/src/services/syncStatusService.js';
import { okJson, failJson } from '../_response.js';

function resolvePeriod(req) {
  const period = req.query.period || req.body?.period || getDefaultPeriod();
  if (!isValidPeriod(period)) {
    const error = new Error('Invalid period. Expected YYYY-MM.');
    error.statusCode = 400;
    throw error;
  }
  return period;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const period = resolvePeriod(req);
    setPeriodStatus(period, { state: 'running', message: 'Sync started' });

    const result = await runInvoiceSync({ period });

    setPeriodStatus(period, {
      state: 'completed',
      message: 'Sync completed',
      runSummary: result.runSummary,
      manifestPath: result.manifestPath,
    });

    return okJson(res, 200, { ok: true, period, ...result });
  } catch (error) {
    return failJson(res, error);
  }
}
