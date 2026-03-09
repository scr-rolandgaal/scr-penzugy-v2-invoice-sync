import express from 'express';
import cors from 'cors';
import archiver from 'archiver';
import { config } from './config.js';
import { getOAuthStartUrl, exchangeOAuthCode } from './services/gmailService.js';
import { consumeOAuthState, clearExpiredOAuthStates } from './services/oauthStateService.js';
import { getDefaultPeriod, isValidPeriod } from './utils/period.js';
import { runInvoiceSync } from './jobs/runInvoiceSync.js';
import { getPeriodStatus, setPeriodStatus } from './services/syncStatusService.js';
import { tryDownloadJson, downloadBuffer, appendFilesToZip } from './services/storageService.js';
import { listGmailAccounts } from './services/gmailTokenStore.js';

const app = express();
const dailyRunState = { lastRunDate: null };

app.use(
  cors({
    origin(origin, cb) {
      if (!origin || config.trustedOrigins.includes(origin)) return cb(null, true);
      return cb(new Error(`Origin not allowed: ${origin}`));
    },
    credentials: false,
  })
);
app.use(express.json({ limit: '2mb' }));

setInterval(clearExpiredOAuthStates, 60 * 1000).unref();

function resolvePeriod(queryPeriod) {
  const period = queryPeriod || getDefaultPeriod();
  if (!isValidPeriod(period)) {
    const error = new Error('Invalid period. Expected YYYY-MM.');
    error.statusCode = 400;
    throw error;
  }
  return period;
}

async function executeSync(period) {
  setPeriodStatus(period, { state: 'running', message: 'Sync started' });
  const result = await runInvoiceSync({ period });
  setPeriodStatus(period, {
    state: 'completed',
    message: 'Sync completed',
    runSummary: result.runSummary,
    manifestPath: result.manifestPath,
  });
  return result;
}

function shouldRunDailySync(now) {
  if (!config.dailySyncEnabled) return false;

  const hour = now.getUTCHours();
  const minute = now.getUTCMinutes();
  if (hour !== config.dailySyncHourUtc || minute > 15) return false;

  const dayKey = now.toISOString().slice(0, 10);
  if (dailyRunState.lastRunDate === dayKey) return false;

  dailyRunState.lastRunDate = dayKey;
  return true;
}

function startDailyScheduler() {
  setInterval(async () => {
    const now = new Date();
    if (!shouldRunDailySync(now)) return;

    const period = getDefaultPeriod(now);
    try {
      await executeSync(period);
      console.log(`[invoice-sync-worker] daily sync finished for ${period}`);
    } catch (error) {
      setPeriodStatus(period, { state: 'failed', message: error.message });
      console.error('[invoice-sync-worker] daily sync failed:', error.message);
    }
  }, 15 * 60 * 1000).unref();
}

app.get('/health', async (_req, res) => {
  const accounts = await listGmailAccounts();
  res.json({
    ok: true,
    now: new Date().toISOString(),
    connectedGmailAccounts: accounts.map((acc) => acc.email),
  });
});

app.get('/auth/gmail/start', (req, res) => {
  const redirectTo = req.query.redirectTo || config.appBaseUrl;
  const url = getOAuthStartUrl(redirectTo);
  res.json({ url });
});

app.get('/auth/gmail/callback', async (req, res, next) => {
  try {
    const code = req.query.code;
    const state = req.query.state;

    if (!code || !state) {
      return res.status(400).send('Missing code or state');
    }

    const statePayload = consumeOAuthState(String(state));
    if (!statePayload) {
      return res.status(400).send('OAuth state expired. Start the login flow again.');
    }

    const account = await exchangeOAuthCode(String(code));
    const redirectTarget = String(statePayload.redirectTo || config.appBaseUrl);
    const url = new URL(redirectTarget);
    url.searchParams.set('gmail_connected', account.email);
    return res.redirect(url.toString());
  } catch (error) {
    return next(error);
  }
});

app.get('/gmail/accounts', async (_req, res) => {
  const accounts = await listGmailAccounts();
  res.json({
    accounts: accounts.map((acc) => ({
      email: acc.email,
      updatedAt: acc.updatedAt,
      hasRefreshToken: Boolean(acc.tokens?.refresh_token),
    })),
  });
});

app.post('/sync/run', async (req, res, next) => {
  try {
    const period = resolvePeriod(req.query.period || req.body?.period);
    const result = await executeSync(period);
    res.json({ ok: true, period, ...result });
  } catch (error) {
    const period = req.query.period || req.body?.period || getDefaultPeriod();
    setPeriodStatus(period, { state: 'failed', message: error.message });
    next(error);
  }
});

app.get('/sync/status', async (req, res, next) => {
  try {
    const period = resolvePeriod(req.query.period);
    res.json(getPeriodStatus(period));
  } catch (error) {
    next(error);
  }
});

app.get('/invoices/manifest', async (req, res, next) => {
  try {
    const period = resolvePeriod(req.query.period);
    const manifestPath = `${config.manifestPrefix}/${period}.json`;
    const manifest = await tryDownloadJson(manifestPath, null);

    if (!manifest) {
      return res.status(404).json({
        error: 'Manifest not found for period',
        period,
      });
    }

    return res.json(manifest);
  } catch (error) {
    return next(error);
  }
});

app.get('/invoices/export.zip', async (req, res, next) => {
  try {
    const period = resolvePeriod(req.query.period);
    const manifestPath = `${config.manifestPrefix}/${period}.json`;
    const manifest = await tryDownloadJson(manifestPath, null);

    if (!manifest) {
      return res.status(404).json({ error: 'Manifest not found', period });
    }

    const matchedFiles = (manifest.matched || []).map((item) => ({
      path: item.path,
      name: item.fileName || `${item.transactionId}.pdf`,
    }));

    const csvPath = manifest.runSummary?.missingCsvPath;

    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="invoices_${period}.zip"`);

    const archive = archiver('zip', { zlib: { level: 9 } });
    archive.on('error', (error) => {
      throw error;
    });

    archive.pipe(res);

    if (matchedFiles.length) {
      await appendFilesToZip(archive, matchedFiles);
    }

    if (csvPath) {
      const csvBuffer = await downloadBuffer(csvPath);
      archive.append(csvBuffer, { name: 'hianyzo_szamlak.csv' });
    }

    archive.append(
      Buffer.from(JSON.stringify(manifest.runSummary || {}, null, 2), 'utf8'),
      { name: 'summary.json' }
    );

    await archive.finalize();
  } catch (error) {
    next(error);
  }
});

app.use((error, _req, res, _next) => {
  const status = error.statusCode || 500;
  res.status(status).json({
    error: error.message || 'Internal server error',
  });
});

app.listen(config.port, () => {
  startDailyScheduler();
  console.log(`[invoice-sync-worker] listening on http://localhost:${config.port}`);
});
