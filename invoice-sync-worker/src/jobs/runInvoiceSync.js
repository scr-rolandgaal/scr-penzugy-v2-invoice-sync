import path from 'path';
import { config } from '../config.js';
import { listGmailAccounts } from '../services/gmailTokenStore.js';
import { collectInvoiceDocuments } from '../services/gmailService.js';
import { getExpenseTransactionsForPeriod } from '../services/transactionsService.js';
import { uploadBuffer, uploadJson, createSignedUrl } from '../services/storageService.js';
import { getDefaultPeriod, periodToPath } from '../utils/period.js';
import { createDocFingerprint, normalizeDocumentInfo, pickBestTransaction } from '../utils/matching.js';

function sanitizeSegment(value) {
  return String(value || 'unknown').replace(/[^a-zA-Z0-9._-]+/g, '_');
}

function toCsv(rows) {
  const header = ['transactionId', 'date', 'partner', 'category', 'amount', 'reason'];
  const lines = [header.join(',')];

  for (const row of rows) {
    const line = [
      row.transactionId,
      row.date,
      row.partner,
      row.category,
      row.amount,
      row.reason,
    ]
      .map((item) => `"${String(item ?? '').replaceAll('"', '""')}"`)
      .join(',');

    lines.push(line);
  }

  return lines.join('\n');
}

function getInvoicePath(period, txId, source, invoiceDate, grossAmount, hash, originalFileName) {
  const { year, month } = periodToPath(period);
  const ext = path.extname(originalFileName || '.pdf') || '.pdf';
  const baseName = `${sanitizeSegment(source)}_${sanitizeSegment(invoiceDate)}_${sanitizeSegment(grossAmount)}_${hash}${ext}`;
  return `invoices/${year}/${month}/${txId}/${baseName}`;
}

function getUnmatchedPath(period, source, hash, originalFileName) {
  const { year, month } = periodToPath(period);
  const ext = path.extname(originalFileName || '.pdf') || '.pdf';
  const baseName = `${sanitizeSegment(source)}_${hash}${ext}`;
  return `unmatched/${year}/${month}/${baseName}`;
}

export async function runInvoiceSync({ period = getDefaultPeriod() } = {}) {
  const transactions = await getExpenseTransactionsForPeriod(period);
  const accounts = await listGmailAccounts();

  const collectedDocuments = [];
  for (const account of accounts) {
    const docs = await collectInvoiceDocuments(account, period);
    collectedDocuments.push(...docs);
  }

  const usedTxIds = new Set();
  const usedDocHashes = new Set();

  const matched = [];
  const uncertain = [];
  const unmatchedDocuments = [];

  for (const document of collectedDocuments) {
    const hash = createDocFingerprint(document.bytes);
    if (usedDocHashes.has(hash)) continue;
    usedDocHashes.add(hash);

    const normalized = normalizeDocumentInfo(document);
    const best = pickBestTransaction(normalized, transactions, usedTxIds);

    if (!best) {
      const unmatchedPath = getUnmatchedPath(period, document.source, hash, document.fileName);
      await uploadBuffer(unmatchedPath, document.bytes, 'application/pdf');
      unmatchedDocuments.push({
        source: document.source,
        sourceAccount: document.sourceAccount,
        fileName: document.fileName,
        path: unmatchedPath,
        hash,
        receivedAt: document.receivedAt,
      });
      continue;
    }

    const invoiceDate = document.receivedAt?.slice(0, 10) || new Date().toISOString().slice(0, 10);
    const grossAmount = Math.round(best.tx.amount);

    const matchedPath = getInvoicePath(
      period,
      best.tx.id,
      document.source,
      invoiceDate,
      grossAmount,
      hash,
      document.fileName
    );

    await uploadBuffer(matchedPath, document.bytes, 'application/pdf');

    const record = {
      transactionId: best.tx.id,
      transactionDate: best.tx.date,
      transactionPartner: best.tx.partner,
      transactionAmount: best.tx.amount,
      source: document.source,
      sourceAccount: document.sourceAccount,
      fileName: document.fileName,
      path: matchedPath,
      hash,
      score: Number(best.score.toFixed(2)),
      confidence: best.confidence,
      receivedAt: document.receivedAt,
    };

    if (best.confidence === 'high') {
      usedTxIds.add(best.tx.id);
      matched.push(record);
    } else {
      uncertain.push(record);
      const unmatchedPath = getUnmatchedPath(period, `${document.source}_low_confidence`, hash, document.fileName);
      await uploadBuffer(unmatchedPath, document.bytes, 'application/pdf');
    }
  }

  const matchedTxIds = new Set(matched.map((row) => row.transactionId));
  const lowConfidenceTxIds = new Set(uncertain.map((row) => row.transactionId));

  const missingTransactions = transactions
    .filter((tx) => !matchedTxIds.has(tx.id) && !lowConfidenceTxIds.has(tx.id))
    .map((tx) => ({
      transactionId: tx.id,
      date: tx.date,
      partner: tx.partner,
      category: tx.category,
      amount: tx.amount,
      reason: 'No matching PDF found in connected Gmail inboxes',
    }));

  const missingCsv = toCsv(missingTransactions);
  const csvPath = `${config.manifestPrefix}/${period}_missing.csv`;
  await uploadBuffer(csvPath, Buffer.from(missingCsv, 'utf8'), 'text/csv; charset=utf-8');

  const manifest = {
    period,
    generatedAt: new Date().toISOString(),
    runSummary: {
      transactionCount: transactions.length,
      connectedAccounts: accounts.map((acc) => acc.email),
      collectedDocuments: collectedDocuments.length,
      matchedCount: matched.length,
      lowConfidenceCount: uncertain.length,
      missingCount: missingTransactions.length,
      unmatchedCount: unmatchedDocuments.length,
      missingCsvPath: csvPath,
    },
    matched,
    lowConfidenceMatches: uncertain,
    missingTransactions,
    unmatchedDocuments,
  };

  const manifestPath = `${config.manifestPrefix}/${period}.json`;
  await uploadJson(manifestPath, manifest);

  const signedManifestUrl = await createSignedUrl(manifestPath, 60 * 10);

  return {
    manifestPath,
    signedManifestUrl,
    runSummary: manifest.runSummary,
  };
}
