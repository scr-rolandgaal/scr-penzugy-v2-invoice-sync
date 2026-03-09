import crypto from 'crypto';

function normalizeText(input = '') {
  return String(input)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function safeNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function parseHufFromText(text = '') {
  const compact = text.replace(/\s/g, '').replace(/,/g, '.');
  const matches = compact.match(/(\d{1,3}(?:[.\s]?\d{3})+|\d+)(?:\.\d{1,2})?/g) || [];
  const parsed = matches
    .map((item) => Number(item.replace(/\./g, '').replace(/\s/g, '')))
    .filter((num) => Number.isFinite(num) && num > 0 && num < 1000000000);

  if (!parsed.length) return null;
  return parsed.sort((a, b) => b - a)[0];
}

function parseDateHint(text = '') {
  const iso = text.match(/(20\d{2})[-_.\/](\d{1,2})[-_.\/](\d{1,2})/);
  if (!iso) return null;
  const y = Number(iso[1]);
  const m = Number(iso[2]);
  const d = Number(iso[3]);
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  return new Date(Date.UTC(y, m - 1, d));
}

export function createDocFingerprint(bytes) {
  return crypto.createHash('sha256').update(bytes).digest('hex').slice(0, 20);
}

export function normalizeDocumentInfo(doc) {
  const sourceText = `${doc.fileName || ''} ${doc.subject || ''} ${doc.snippet || ''} ${doc.from || ''}`;

  return {
    amountHint: safeNumber(doc.amountHint) ?? parseHufFromText(sourceText),
    partnerHint: normalizeText(doc.partnerHint || doc.from || doc.subject || ''),
    dateHint: doc.dateHint ? new Date(doc.dateHint) : parseDateHint(sourceText) || new Date(doc.receivedAt),
    text: normalizeText(sourceText),
  };
}

function scoreAmount(txAmount, hintAmount) {
  if (!hintAmount) return 0;
  const diff = Math.abs(Number(txAmount) - Number(hintAmount));
  if (diff <= 1) return 0.55;
  if (diff <= 50) return 0.35;
  if (diff <= 250) return 0.2;
  return 0;
}

function scoreDate(txDate, hintDate) {
  if (!hintDate || Number.isNaN(hintDate.getTime())) return 0;
  const a = Date.UTC(new Date(txDate).getUTCFullYear(), new Date(txDate).getUTCMonth(), new Date(txDate).getUTCDate());
  const b = Date.UTC(hintDate.getUTCFullYear(), hintDate.getUTCMonth(), hintDate.getUTCDate());
  const diffDays = Math.abs(a - b) / 86400000;

  if (diffDays <= 3) return 0.2;
  if (diffDays <= 10) return 0.1;
  return 0;
}

function scorePartner(partner, text) {
  const normalizedPartner = normalizeText(partner);
  if (!normalizedPartner || normalizedPartner.length < 3) return 0;

  if (text.includes(normalizedPartner)) return 0.25;

  const words = normalizedPartner.split(' ').filter((w) => w.length > 2);
  if (!words.length) return 0;

  const hits = words.filter((w) => text.includes(w)).length;
  if (hits >= 2) return 0.2;
  if (hits === 1) return 0.1;
  return 0;
}

export function pickBestTransaction(documentInfo, transactions, alreadyMatchedTxIds) {
  const scored = transactions
    .filter((tx) => !alreadyMatchedTxIds.has(tx.id))
    .map((tx) => {
      const score =
        scoreAmount(tx.amount, documentInfo.amountHint) +
        scorePartner(tx.partner, documentInfo.text) +
        scoreDate(tx.date, documentInfo.dateHint);

      return { tx, score: Math.min(score, 1) };
    })
    .sort((a, b) => b.score - a.score);

  if (!scored.length) return null;

  const best = scored[0];
  if (best.score >= 0.8) return { tx: best.tx, confidence: 'high', score: best.score };
  if (best.score >= 0.55) return { tx: best.tx, confidence: 'low', score: best.score };
  return null;
}
