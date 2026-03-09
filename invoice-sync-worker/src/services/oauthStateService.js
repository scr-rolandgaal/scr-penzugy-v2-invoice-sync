import crypto from 'crypto';
import { config } from '../config.js';

function getStateSecret() {
  return process.env.OAUTH_STATE_SECRET || process.env.GOOGLE_CLIENT_SECRET || 'state-secret-dev';
}

function encodeBase64Url(input) {
  return Buffer.from(input, 'utf8').toString('base64url');
}

function decodeBase64Url(input) {
  return Buffer.from(input, 'base64url').toString('utf8');
}

function sign(payloadText) {
  return crypto.createHmac('sha256', getStateSecret()).update(payloadText).digest('base64url');
}

export function createOAuthState(payload = {}) {
  const statePayload = {
    ...payload,
    exp: Date.now() + config.oauthStateTtlMs,
  };

  const text = JSON.stringify(statePayload);
  const encoded = encodeBase64Url(text);
  const signature = sign(encoded);
  return `${encoded}.${signature}`;
}

export function consumeOAuthState(state) {
  if (!state || typeof state !== 'string' || !state.includes('.')) return null;

  const [encoded, providedSignature] = state.split('.');
  const expectedSignature = sign(encoded);

  if (providedSignature !== expectedSignature) return null;

  try {
    const payload = JSON.parse(decodeBase64Url(encoded));
    if (!payload.exp || payload.exp < Date.now()) return null;

    const { exp, ...rest } = payload;
    return rest;
  } catch {
    return null;
  }
}

export function clearExpiredOAuthStates() {
  // No-op in stateless mode.
}
