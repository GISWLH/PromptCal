// Self-hosted Android OTA store tests.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pc-ota-'));
Object.assign(process.env, { DATA_DIR: dir, API_TOKEN: 'test-token-0123456789', PROMPTCAL_ENV: path.join(dir, 'none.env') });

const ota = await import('../src/ota.ts');

test('OTA store initially returns null', () => {
  assert.equal(ota.getAndroidRelease(), null);
});

test('saveAndroidRelease validates inputs, verifies PK header, and computes exact sha256', async () => {
  const payload = Buffer.concat([Buffer.from('PK\x03\x04'), Buffer.alloc(2048, 0x41)]);
  const expectedHash = crypto.createHash('sha256').update(payload).digest('hex');

  const meta = await ota.saveAndroidRelease(
    Readable.from([payload]) as any,
    new URLSearchParams({ versionCode: '8', versionName: '0.7.1', notes: 'OTA update test' }),
  );
  assert.equal(meta.versionCode, 8);
  assert.equal(meta.versionName, '0.7.1');
  assert.equal(meta.size, payload.length);
  assert.equal(meta.sha256, expectedHash);
  assert.deepEqual(ota.getAndroidRelease(), meta);

  // Reject non-PK archive
  await assert.rejects(
    ota.saveAndroidRelease(
      Readable.from([Buffer.alloc(2048, 0x42)]) as any,
      new URLSearchParams({ versionCode: '9', versionName: '0.7.2' }),
    ),
    /PK header/,
  );

  // Reject invalid versionCode
  await assert.rejects(
    ota.saveAndroidRelease(
      Readable.from([payload]) as any,
      new URLSearchParams({ versionCode: '0', versionName: '0.7.2' }),
    ),
    /versionCode/,
  );

  // Previous valid release remains intact
  assert.equal(ota.getAndroidRelease()?.versionCode, 8);
});
