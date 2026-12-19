#!/usr/bin/env node
// Uploads a signed Android APK to the PromptCal server's self-hosted OTA endpoint.
// Usage: node server/deploy/push-apk.mjs <apk-path> <versionCode> <versionName> [notes]
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import path from 'node:path';

const [, , apkFile, versionCode, versionName, ...noteParts] = process.argv;
if (!apkFile || !versionCode || !versionName) {
  console.error('Usage: node server/deploy/push-apk.mjs <apk-path> <versionCode> <versionName> [notes]');
  process.exit(1);
}

const connPath = path.resolve(import.meta.dirname, '../../deploy-out/connection.json');
if (!fs.existsSync(connPath)) {
  console.error(`Missing connection bundle: ${connPath}`);
  process.exit(1);
}
const conn = JSON.parse(fs.readFileSync(connPath, 'utf8'));
const stat = fs.statSync(apkFile);
const notes = noteParts.join(' ').trim();

const url = new URL('/api/android/release', conn.serverUrl);
url.searchParams.set('versionCode', String(versionCode));
url.searchParams.set('versionName', String(versionName));
if (notes) url.searchParams.set('notes', notes);

const mod = url.protocol === 'https:' ? https : http;
const req = mod.request(url, {
  method: 'PUT',
  ca: conn.caPem || undefined,
  headers: {
    Authorization: `Bearer ${conn.token}`,
    'Content-Type': 'application/vnd.android.package-archive',
    'Content-Length': String(stat.size),
  },
}, (res) => {
  let body = '';
  res.on('data', (c) => { body += c; });
  res.on('end', () => {
    if (res.statusCode && res.statusCode >= 200 && res.statusCode < 300) {
      try {
        const j = JSON.parse(body);
        console.log(JSON.stringify({ ok: true, ...j.android }, null, 2));
      } catch {
        console.log(body);
      }
      process.exit(0);
    } else {
      console.error(`Upload failed (${res.statusCode}): ${body}`);
      process.exit(1);
    }
  });
});

req.on('error', (err) => {
  console.error('Upload error:', err.message);
  process.exit(1);
});

fs.createReadStream(apkFile).pipe(req);
