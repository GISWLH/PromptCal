// Self-hosted Android OTA update store: stores latest signed APK + metadata on disk under <dataDir>/android/.
import crypto from 'node:crypto';
import fs from 'node:fs';
import type http from 'node:http';
import path from 'node:path';
import { config } from './config.ts';
import { bumpVersion } from './db.ts';
import { HttpError } from './util.ts';

const otaDir = path.join(config.dataDir, 'android');
const apkPath = path.join(otaDir, 'latest.apk');
const metaPath = path.join(otaDir, 'latest.json');
const MAX_APK_BYTES = 80_000_000;

export interface AndroidReleaseMeta {
  versionCode: number;
  versionName: string;
  size: number;
  sha256: string;
  notes: string;
  updatedAt: string;
}

export function getAndroidRelease(): AndroidReleaseMeta | null {
  try {
    if (!fs.existsSync(metaPath) || !fs.existsSync(apkPath)) return null;
    const raw = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
    if (!Number.isInteger(raw.versionCode) || raw.versionCode <= 0 || !raw.versionName) return null;
    return {
      versionCode: raw.versionCode,
      versionName: String(raw.versionName),
      size: Number(raw.size) || fs.statSync(apkPath).size,
      sha256: String(raw.sha256 || '').toLowerCase(),
      notes: String(raw.notes || ''),
      updatedAt: String(raw.updatedAt || ''),
    };
  } catch {
    return null;
  }
}

export async function saveAndroidRelease(req: http.IncomingMessage, query: URLSearchParams): Promise<AndroidReleaseMeta> {
  const versionCode = Number(query.get('versionCode') || 0);
  const versionName = (query.get('versionName') || '').trim();
  const notes = (query.get('notes') || '').trim().slice(0, 500);

  if (!Number.isInteger(versionCode) || versionCode <= 0) {
    throw new HttpError(400, 'versionCode must be a positive integer');
  }
  if (!versionName || versionName.length > 40) {
    throw new HttpError(400, 'versionName is required (max 40 chars)');
  }

  fs.mkdirSync(otaDir, { recursive: true });
  const tmpPath = apkPath + '.tmp';
  const hash = crypto.createHash('sha256');
  const ws = fs.createWriteStream(tmpPath);
  let size = 0;

  try {
    for await (const chunk of req) {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      size += buf.length;
      if (size > MAX_APK_BYTES) {
        throw new HttpError(413, 'APK too large');
      }
      hash.update(buf);
      if (!ws.write(buf)) {
        await new Promise<void>((resolve, reject) => {
          ws.once('drain', resolve);
          ws.once('error', reject);
        });
      }
    }
    await new Promise<void>((resolve, reject) => {
      ws.end((err?: Error | null) => (err ? reject(err) : resolve()));
    });

    if (size < 1024) {
      throw new HttpError(400, 'Empty or truncated APK body');
    }

    // Verify ZIP/APK magic header ("PK")
    const fd = fs.openSync(tmpPath, 'r');
    const magic = Buffer.alloc(2);
    try {
      fs.readSync(fd, magic, 0, 2, 0);
    } finally {
      fs.closeSync(fd);
    }
    if (magic[0] !== 0x50 || magic[1] !== 0x4b) {
      throw new HttpError(400, 'Invalid APK archive (missing PK header)');
    }

    fs.renameSync(tmpPath, apkPath);
    const meta: AndroidReleaseMeta = {
      versionCode,
      versionName,
      size,
      sha256: hash.digest('hex'),
      notes,
      updatedAt: new Date().toISOString(),
    };
    fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2));
    bumpVersion();
    return meta;
  } catch (e) {
    ws.destroy();
    try { fs.rmSync(tmpPath, { force: true }); } catch { /* ignore */ }
    throw e;
  }
}

export function streamAndroidApk(res: http.ServerResponse) {
  const meta = getAndroidRelease();
  if (!meta) throw new HttpError(404, 'No Android APK uploaded on server');
  const stat = fs.statSync(apkPath);
  const safeName = meta.versionName.replace(/[^A-Za-z0-9._-]/g, '_');
  res.writeHead(200, {
    'Content-Type': 'application/vnd.android.package-archive',
    'Content-Length': String(stat.size),
    'Content-Disposition': `attachment; filename="PromptCal-v${safeName}-android.apk"`,
    'X-SHA256': meta.sha256,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  fs.createReadStream(apkPath).pipe(res);
}
