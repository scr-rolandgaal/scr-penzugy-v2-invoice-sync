import { Readable } from 'stream';
import { config } from '../config.js';
import { supabaseAdmin } from './supabaseClient.js';

const bucket = config.invoiceBucket;

export async function uploadBuffer(path, bytes, contentType = 'application/octet-stream') {
  const { error } = await supabaseAdmin.storage
    .from(bucket)
    .upload(path, bytes, { upsert: true, contentType });

  if (error) {
    throw new Error(`Storage upload failed (${path}): ${error.message}`);
  }

  return { path };
}

export async function downloadBuffer(path) {
  const { data, error } = await supabaseAdmin.storage.from(bucket).download(path);

  if (error) {
    throw new Error(`Storage download failed (${path}): ${error.message}`);
  }

  const arrayBuffer = await data.arrayBuffer();
  return Buffer.from(arrayBuffer);
}

export async function tryDownloadJson(path, fallback = null) {
  try {
    const buffer = await downloadBuffer(path);
    return JSON.parse(buffer.toString('utf8'));
  } catch {
    return fallback;
  }
}

export async function uploadJson(path, payload) {
  const bytes = Buffer.from(JSON.stringify(payload, null, 2), 'utf8');
  await uploadBuffer(path, bytes, 'application/json; charset=utf-8');
}

export async function createSignedUrl(path, expiresInSeconds = 60 * 30) {
  const { data, error } = await supabaseAdmin.storage
    .from(bucket)
    .createSignedUrl(path, expiresInSeconds);

  if (error) {
    throw new Error(`Cannot create signed URL for ${path}: ${error.message}`);
  }

  return data.signedUrl;
}

export async function appendFilesToZip(archive, files) {
  for (const file of files) {
    const buffer = await downloadBuffer(file.path);
    archive.append(Readable.from(buffer), { name: file.name });
  }
}
