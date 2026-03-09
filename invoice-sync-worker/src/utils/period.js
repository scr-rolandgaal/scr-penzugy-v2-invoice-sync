export function isValidPeriod(period) {
  return /^\d{4}-\d{2}$/.test(period);
}

export function getDefaultPeriod(referenceDate = new Date()) {
  const y = referenceDate.getUTCFullYear();
  const m = String(referenceDate.getUTCMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function periodToDateRange(period) {
  if (!isValidPeriod(period)) {
    throw new Error(`Invalid period format: ${period}`);
  }

  const [yearText, monthText] = period.split('-');
  const year = Number(yearText);
  const monthIndex = Number(monthText) - 1;

  const start = new Date(Date.UTC(year, monthIndex, 1, 0, 0, 0));
  const end = new Date(Date.UTC(year, monthIndex + 1, 1, 0, 0, 0));

  return { start, end };
}

export function periodToPath(period) {
  const [year, month] = period.split('-');
  return { year, month };
}

export function toIsoDate(date) {
  return date.toISOString().slice(0, 10);
}
