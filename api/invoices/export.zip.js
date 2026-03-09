import archiver from 'archiver';
import { config } from '../../invoice-sync-worker/src/config.js';
import { getDefaultPeriod, isValidPeriod } from '../../invoice-sync-worker/src/utils/period.js';
import { tryDownloadJson, appendFilesToZip, downloadBuffer } from '../../invoice-sync-worker/src/services/storageService.js';

export default async function handler(req, res) {
  try {
    const period = req.query.period || getDefaultPeriod();
    if (!isValidPeriod(period)) {
      return res.status(400).json({ error: 'Invalid period. Expected YYYY-MM.' });
    }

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
    if (!res.headersSent) {
      return res.status(error?.statusCode || 500).json({ error: error?.message || 'ZIP export failed' });
    }
    return res.end();
  }
}
