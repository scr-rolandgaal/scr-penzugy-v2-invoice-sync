const API_BASE = (import.meta.env.VITE_INVOICE_SYNC_API_BASE || '').replace(/\/$/, '');

function buildUrl(path) {
  if (!API_BASE) return path;
  return `${API_BASE}${path}`;
}

async function parseResponse(response) {
  if (response.ok) {
    const contentType = response.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      return response.json();
    }
    return response;
  }

  let details = `Request failed (${response.status})`;
  try {
    const data = await response.json();
    details = data.error || details;
  } catch {
    // ignore JSON parse errors
  }

  throw new Error(details);
}

export async function getInvoiceManifest(period) {
  const response = await fetch(buildUrl(`/api/invoices/manifest?period=${encodeURIComponent(period)}`));
  return parseResponse(response);
}

export async function runInvoiceSync(period) {
  const response = await fetch(buildUrl(`/api/sync/run?period=${encodeURIComponent(period)}`), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ period }),
  });

  return parseResponse(response);
}

export async function getSyncStatus(period) {
  const response = await fetch(buildUrl(`/api/sync/status?period=${encodeURIComponent(period)}`));
  return parseResponse(response);
}

export async function getGmailAuthStartUrl(redirectTo = window.location.origin) {
  const response = await fetch(buildUrl(`/api/auth/gmail/start?redirectTo=${encodeURIComponent(redirectTo)}`));
  const data = await parseResponse(response);
  return data.url;
}

export async function fetchGmailAccounts() {
  const response = await fetch(buildUrl('/api/gmail/accounts'));
  return parseResponse(response);
}

export async function downloadInvoiceZip(period) {
  const response = await fetch(buildUrl(`/api/invoices/export.zip?period=${encodeURIComponent(period)}`));
  if (!response.ok) {
    await parseResponse(response);
  }

  const blob = await response.blob();
  const downloadUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = downloadUrl;
  anchor.download = `invoices_${period}.zip`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(downloadUrl);
}
