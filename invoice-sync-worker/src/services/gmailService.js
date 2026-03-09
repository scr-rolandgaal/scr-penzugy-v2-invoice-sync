import { google } from 'googleapis';
import { config } from '../config.js';
import { createOAuthState } from './oauthStateService.js';
import { saveGmailAccount } from './gmailTokenStore.js';
import { periodToDateRange, toIsoDate } from '../utils/period.js';

function createOAuthClient() {
  return new google.auth.OAuth2(
    config.googleClientId,
    config.googleClientSecret,
    config.googleRedirectUri
  );
}

function decodeBase64Url(input = '') {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  return Buffer.from(normalized, 'base64');
}

function flattenParts(parts = [], bag = []) {
  for (const part of parts) {
    bag.push(part);
    if (part.parts?.length) flattenParts(part.parts, bag);
  }
  return bag;
}

function sanitizeFileName(fileName, fallback) {
  const base = (fileName || fallback || 'invoice.pdf').replace(/[^a-zA-Z0-9._-]+/g, '_');
  return base.toLowerCase().endsWith('.pdf') ? base : `${base}.pdf`;
}

function buildSearchQuery(period) {
  const { start, end } = periodToDateRange(period);
  const after = toIsoDate(start).replace(/-/g, '/');
  const before = toIsoDate(end).replace(/-/g, '/');

  const baseSegments = [
    'has:attachment',
    'filename:pdf',
    `after:${after}`,
    `before:${before}`,
  ];

  if (config.providerSenders.length) {
    const senderQuery = config.providerSenders.map((sender) => `from:${sender}`).join(' OR ');
    baseSegments.push(`(${senderQuery})`);
  }

  return baseSegments.join(' ');
}

function inferSource({ from, subject, fileName }) {
  const text = `${from || ''} ${subject || ''} ${fileName || ''}`.toLowerCase();
  if (text.includes('billingo')) return 'billingo';
  if (text.includes('szamlazz')) return 'szamlazzhu';
  if (text.includes('google')) return 'google';
  if (text.includes('openai') || text.includes('chatgpt')) return 'chatgpt';
  if (text.includes('claude') || text.includes('anthropic')) return 'claude';
  if (text.includes('removebg')) return 'removebg';
  if (text.includes('freepik')) return 'freepik';
  return 'unknown';
}

export function getOAuthStartUrl(redirectTo) {
  const state = createOAuthState({ redirectTo: redirectTo || config.appBaseUrl });
  const oauth2 = createOAuthClient();

  const url = oauth2.generateAuthUrl({
    access_type: 'offline',
    prompt: 'consent',
    scope: config.gmailScopes,
    state,
  });

  return url;
}

export async function exchangeOAuthCode(code) {
  const oauth2 = createOAuthClient();
  const { tokens } = await oauth2.getToken(code);

  oauth2.setCredentials(tokens);

  const oauth2Api = google.oauth2({ version: 'v2', auth: oauth2 });
  const { data } = await oauth2Api.userinfo.get();

  if (!data?.email) {
    throw new Error('Gmail OAuth did not return email');
  }

  await saveGmailAccount({
    email: data.email,
    tokens,
  });

  return {
    email: data.email,
    scope: tokens.scope,
    expiryDate: tokens.expiry_date,
  };
}

export async function refreshAccessToken(account) {
  const oauth2 = createOAuthClient();
  oauth2.setCredentials(account.tokens);

  if (!account.tokens.refresh_token && account.tokens.expiry_date && account.tokens.expiry_date > Date.now()) {
    return account;
  }

  const { credentials } = await oauth2.refreshAccessToken();

  const merged = {
    ...account,
    tokens: {
      ...account.tokens,
      ...credentials,
      refresh_token: account.tokens.refresh_token || credentials.refresh_token,
    },
  };

  await saveGmailAccount(merged);
  return merged;
}

export async function collectInvoiceDocuments(account, period) {
  const readyAccount = await refreshAccessToken(account);
  const oauth2 = createOAuthClient();
  oauth2.setCredentials(readyAccount.tokens);
  const gmail = google.gmail({ version: 'v1', auth: oauth2 });

  const query = buildSearchQuery(period);
  const docs = [];
  let pageToken = undefined;

  do {
    const res = await gmail.users.messages.list({
      userId: 'me',
      q: query,
      maxResults: 100,
      pageToken,
    });

    const messages = res.data.messages || [];

    for (const message of messages) {
      const full = await gmail.users.messages.get({
        userId: 'me',
        id: message.id,
        format: 'full',
      });

      const payload = full.data.payload || {};
      const headers = payload.headers || [];
      const from = headers.find((h) => h.name?.toLowerCase() === 'from')?.value || '';
      const subject = headers.find((h) => h.name?.toLowerCase() === 'subject')?.value || '';
      const internalDate = Number(full.data.internalDate || Date.now());
      const snippet = full.data.snippet || '';

      const parts = flattenParts(payload.parts || []);
      const attachmentParts = parts.filter((part) => {
        const isPdf = part.mimeType === 'application/pdf' || (part.filename || '').toLowerCase().endsWith('.pdf');
        return isPdf && part.body?.attachmentId;
      });

      for (const part of attachmentParts) {
        const attachment = await gmail.users.messages.attachments.get({
          userId: 'me',
          messageId: message.id,
          id: part.body.attachmentId,
        });

        const bytes = decodeBase64Url(attachment.data.data || '');
        const fileName = sanitizeFileName(part.filename, `${message.id}_${part.body.attachmentId}.pdf`);

        docs.push({
          sourceAccount: readyAccount.email,
          gmailMessageId: message.id,
          gmailAttachmentId: part.body.attachmentId,
          from,
          subject,
          snippet,
          receivedAt: new Date(internalDate).toISOString(),
          source: inferSource({ from, subject, fileName }),
          fileName,
          bytes,
        });
      }
    }

    pageToken = res.data.nextPageToken;
  } while (pageToken);

  return docs;
}
