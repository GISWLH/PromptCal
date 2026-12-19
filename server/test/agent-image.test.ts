// Multimodal image sanitizer, history normalization, and image digest helper tests.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pc-img-'));
Object.assign(process.env, { DATA_DIR: dir, API_TOKEN: 'test-token-0123456789', PROMPTCAL_ENV: path.join(dir, 'none.env') });

const agent = await import('../src/agent.ts');
const digest = await import('../src/digest.ts');

const PNG_1X1 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const JPG_SAMPLE = 'data:image/jpg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/';

test('cleanImages validates, normalizes jpg->jpeg, strips whitespace, and caps at 4', () => {
  const out = agent.cleanImages([
    PNG_1X1,
    `  ${JPG_SAMPLE}  `,
    'data:image/webp;base64, UklG\nRg==',
    'data:image/gif;base64,R0lGODlhAQABAAAAACw=',
    'data:image/png;base64,AAAA', // 5th should be capped
    'https://evil.example/a.png',
    'data:text/html;base64,PHNjcmlwdD4=',
    'not-an-image',
    42,
  ]);
  assert.equal(out.length, 4);
  assert.equal(out[0], PNG_1X1);
  assert.ok(out[1].startsWith('data:image/jpeg;base64,'));
  assert.equal(out[2], 'data:image/webp;base64,UklGRg==');
  assert.ok(out[3].startsWith('data:image/gif;base64,'));
  assert.deepEqual(agent.cleanImages('bad'), []);
  assert.deepEqual(agent.cleanImages(['https://example.com/x.png', 'data:image/svg+xml;base64,AAAA']), []);
});

test('normalizeHistory keeps image_url arrays only on the last 2 image-bearing user turns', () => {
  const history = [
    { role: 'user' as const, content: 'first shot', images: [PNG_1X1] },
    { role: 'assistant' as const, content: 'got first' },
    { role: 'user' as const, content: 'second shot', images: [PNG_1X1] },
    { role: 'assistant' as const, content: 'got second' },
    { role: 'user' as const, content: '', images: [PNG_1X1, JPG_SAMPLE] },
  ];
  const norm = agent.normalizeHistory(history);
  assert.equal(norm.length, 5);
  // First image turn collapsed to text placeholder
  assert.equal(typeof norm[0].content, 'string');
  assert.match(norm[0].content, /first shot/);
  assert.match(norm[0].content, /\[Attached 1 image\(s\) earlier\]/);
  // Last two image turns keep multimodal content arrays
  assert.ok(Array.isArray(norm[2].content));
  assert.equal(norm[2].content[0].text, 'second shot');
  assert.equal(norm[2].content[1].type, 'image_url');
  assert.equal(norm[2].content[1].image_url.url, PNG_1X1);
  assert.ok(Array.isArray(norm[4].content));
  assert.match(norm[4].content[0].text, /attached image\(s\) without extra text/i);
  assert.equal(norm[4].content.length, 3);
  assert.equal(norm[4].content[2].image_url.url, 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/');
});

test('composeImageText and parseDigest format image summaries cleanly', () => {
  const parsed = digest.parseDigest('```json\n{"title":"学术讲座海报","gist":"周五下午三点在B201报告","points":["时间：周五 15:00","地点：B201"]}\n```');
  assert.ok(parsed);
  assert.equal(parsed.title, '学术讲座海报');
  assert.equal(parsed.points.length, 2);
  assert.equal(
    digest.composeImageText(parsed.title, parsed.gist),
    '🖼 学术讲座海报 — 周五下午三点在B201报告',
  );
  assert.equal(
    digest.composeImageText(parsed.title, parsed.gist, '记得去听'),
    '🖼 学术讲座海报 — 周五下午三点在B201报告 (记得去听)',
  );
});
