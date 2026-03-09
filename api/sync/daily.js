import { runInvoiceSync } from '../../invoice-sync-worker/src/jobs/runInvoiceSync.js';
import { getDefaultPeriod } from '../../invoice-sync-worker/src/utils/period.js';

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const cronSecret = process.env.CRON_SECRET;
  if (cronSecret) {
    const provided = req.headers['x-cron-secret'];
    if (provided !== cronSecret) {
      return res.status(401).json({ error: 'Unauthorized cron call' });
    }
  }

  try {
    const period = req.query.period || getDefaultPeriod();
    const result = await runInvoiceSync({ period });
    return res.status(200).json({ ok: true, period, ...result });
  } catch (error) {
    return res.status(error?.statusCode || 500).json({ error: error?.message || 'Daily sync failed' });
  }
}
