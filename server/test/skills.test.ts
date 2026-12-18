// Link-reading skills and Inbox link summaries. Run: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pc-skills-'));
Object.assign(process.env, { DATA_DIR: dir, API_TOKEN: 'test-token-0123456789', PROMPTCAL_ENV: path.join(dir, 'none.env') });
const html = await import('../src/skills/html.ts');
const httpm = await import('../src/skills/http.ts');
const skills = await import('../src/skills/index.ts');
const { parseWechat } = await import('../src/skills/wechat.ts');
const { parseZhihuPage, zhihuKind } = await import('../src/skills/zhihu.ts');
const { parseXhs, initialState, xhsNoteId } = await import('../src/skills/xhs.ts');
const { tweetRef, syndicationToken, fromFx } = await import('../src/skills/x.ts');
const { rewrite } = await import('../src/skills/web.ts');
const digest = await import('../src/digest.ts');
const inbox = await import('../src/inbox.ts');
const db = await import('../src/db.ts');

test('htmlToText keeps paragraphs, bullets and headings and drops scripts', () => {
  const t = html.htmlToText('<h2>Data</h2><p>One&nbsp;&amp; two</p><script>x()</script><ul><li>a</li><li>b</li></ul><p>3 &lt; 4 &#x4e2d;</p>');
  assert.equal(t, '## Data\n\nOne & two\n\n- a\n- b\n\n3 < 4 中');
});

test('meta and mainText find the article', () => {
  const page = `<html><head><meta content="Hello" property="og:title"><title>T</title></head><body><nav>${'menu '.repeat(80)}</nav>
    <article><h1>Title</h1><p>${'Body text. '.repeat(30)}</p><aside>ads</aside></article><footer>foot</footer></body></html>`;
  assert.equal(html.meta(page, 'og:title'), 'Hello');
  const main = html.mainText(page);
  assert.match(main, /^## Title\n\nBody text\./);
  assert.doesNotMatch(main, /menu|ads|foot/);
  assert.equal(html.innerOf('<div id="a"><div>x</div><div>y</div></div><div>z</div>', /<div id="a">/), '<div>x</div><div>y</div>');
});

test('private and loopback addresses are refused', async () => {
  for (const ip of ['127.0.0.1', '10.1.2.3', '192.168.1.1', '172.20.0.1', '169.254.169.254', '100.100.1.1', '::1', 'fd00::1', '::ffff:127.0.0.1']) {
    assert.ok(httpm.isPrivateIp(ip), ip);
  }
  for (const ip of ['8.8.8.8', '198.18.3.73', '2606:4700::1111']) assert.ok(!httpm.isPrivateIp(ip), ip);
  await assert.rejects(skills.readUrl('http://127.0.0.1:1/x'), /private|Local/);
  await assert.rejects(skills.readUrl('file:///etc/passwd'), /not a web link/);
});

test('links route to the right skill', () => {
  const id = (u: string) => skills.skillFor(u).id;
  assert.equal(id('https://mp.weixin.qq.com/s/abc'), 'wechat');
  assert.equal(id('https://zhuanlan.zhihu.com/p/123'), 'zhihu');
  assert.equal(id('https://link.zhihu.com/?target=https%3A//x.com/a/status/1'), 'x');
  assert.equal(id('http://xhslink.com/a/AbC'), 'xhs');
  assert.equal(id('https://twitter.com/a/status/1'), 'x');
  assert.equal(id('https://example.com/post'), 'web');
  assert.deepEqual(skills.findUrls('看 https://a.com/x，和 [t](https://b.com/y). 以及https://c.com/z。'), ['https://a.com/x', 'https://b.com/y', 'https://c.com/z']);
  assert.equal(rewrite('https://arxiv.org/pdf/1706.03762v7'), 'https://arxiv.org/abs/1706.03762v7');
});

test('WeChat article page', () => {
  const page = `<script>var nickname = htmlDecode("GIS数据工坊");var msg_title = '全球水质\\x26站点'.html(false);var ct = "1734307200";</script>
    <div class="rich_media_content" id="js_content" style="visibility:hidden"><p>第一段</p><section><p>第二段</p></section></div>`;
  const r = parseWechat(page, 'https://mp.weixin.qq.com/s/x');
  assert.equal(r.title, '全球水质&站点');
  assert.equal(r.author, 'GIS数据工坊');
  assert.equal(r.published, '2024-12-16');
  assert.equal(r.text, '第一段\n\n第二段');
  assert.throws(() => parseWechat('<p>环境异常</p><p>完成验证后即可继续访问</p>', 'u'), (e: any) => e.code === 'blocked');
});

test('Zhihu initial data for articles and answers', () => {
  const data = { initialState: { entities: {
    articles: { 11: { title: 'AI 的品味', content: '<p>正文</p>', author: { name: '张三' }, created: 1700000000 } },
    answers: { 22: { content: '<p>回答</p>', author: { name: '李四' }, question: { id: '33' } } },
    questions: { 33: { title: '问题标题' } },
  } } };
  const page = `<script id="js-initialData" type="text/json">${JSON.stringify(data)}</script>`;
  const a = parseZhihuPage(page, 'u', zhihuKind(new URL('https://zhuanlan.zhihu.com/p/11'))!);
  assert.deepEqual([a.title, a.author, a.text, a.published], ['AI 的品味', '张三', '正文', '2023-11-14']);
  const b = parseZhihuPage(page, 'u', zhihuKind(new URL('https://www.zhihu.com/question/33/answer/22'))!);
  assert.deepEqual([b.title, b.author, b.text], ['问题标题', '李四', '回答']);
  assert.deepEqual(zhihuKind(new URL('https://www.zhihu.com/pin/44')), { type: 'pin', id: '44' });
});

test('Xiaohongshu initial state (with bare undefined)', () => {
  const st = `{"note":{"noteDetailMap":{"6aae35c30000000012026b11":{"comments":undefined,"note":{"noteId":"6aae35c30000000012026b11","title":"京都三日","desc":"红叶季 #旅行[话题]# 攻略","type":"normal","time":1731234567000,"user":{"nickname":"小鹿"},"tagList":[{"name":"旅行"}],"imageList":[{},{}]}}}}}`;
  const page = `<script>window.__INITIAL_STATE__=${st}</script>`;
  assert.ok(initialState(page));
  const r = parseXhs(page, 'u', '6aae35c30000000012026b11');
  assert.equal(r.title, '京都三日');
  assert.equal(r.author, '小鹿');
  assert.match(r.text, /^红叶季 #旅行 攻略\n\n标签：#旅行\n\n（2 张图片）$/);
  assert.equal(xhsNoteId(new URL('https://www.xiaohongshu.com/discovery/item/6aae35c30000000012026b11?xsec_token=a')), '6aae35c30000000012026b11');
  assert.throws(() => parseXhs('<title>小红书 - 你访问的页面不见了</title>', 'u', null), (e: any) => e.code === 'needs_login');
});

test('X posts and articles', () => {
  assert.deepEqual(tweetRef(new URL('https://x.com/jack/status/20?s=46')), { user: 'jack', id: '20' });
  assert.deepEqual(tweetRef(new URL('https://x.com/i/web/status/20')), { user: 'i', id: '20' });
  assert.equal(tweetRef(new URL('https://x.com/jack')), null);
  assert.match(syndicationToken('1861626580579360783'), /^[0-9a-z]+$/);
  const r = fromFx({ text: 'hi', author: { name: 'J', screen_name: 'j' }, created_at: 'Tue Mar 21 20:50:14 +0000 2006', quote: { text: 'q', author: { name: 'Q', screen_name: 'q' } } }, 'u');
  assert.equal(r.author, 'J (@j)');
  assert.equal(r.published, '2006-03-21');
  assert.match(r.text, /^hi\n\n> 引用 Q \(@q\): q$/);
  const a = fromFx({ article: { title: 'Long read', content: { blocks: [{ type: 'header-two', text: 'Intro' }, { type: 'unstyled', text: 'Body' }] } } }, 'u');
  assert.equal(a.title, 'Long read');
  assert.equal(a.text, '## Intro\nBody');
});

test('skill settings never echo cookies', () => {
  const s = skills.updateSkills({ autoSummarize: false, skills: { zhihu: { cookie: 'Cookie: z_c0=secret; d_c0=abc\n' }, x: { enabled: false } } });
  const z = s.skills.find((k: any) => k.id === 'zhihu')!;
  assert.equal(z.hasCookie, true);
  assert.ok(!JSON.stringify(s).includes('secret'));
  assert.equal(db.getSetting<any>('skills', {}).cookies.zhihu, 'z_c0=secret; d_c0=abc');
  assert.equal(s.skills.find((k: any) => k.id === 'x')!.enabled, false);
  assert.equal(s.autoSummarize, false);
  const t = skills.updateSkills({ autoSummarize: true, skills: { zhihu: { cookie: '' }, x: { enabled: true } } });
  assert.equal(t.skills.find((k: any) => k.id === 'zhihu')!.hasCookie, false);
  assert.equal(t.skills.find((k: any) => k.id === 'x')!.enabled, true);
});

test('compose writes the titled Inbox line and keeps the user’s words', () => {
  const u = 'https://mp.weixin.qq.com/s/abc';
  assert.equal(digest.compose(u, u, '水质站点数据[全球]', '1940–2026 年站点记录'), `[水质站点数据全球](${u}) — 1940–2026 年站点记录`);
  assert.equal(digest.compose(`有意思 ${u}`, u, 'T', 'G'), `有意思 [T](${u}) — G`);
  assert.equal(digest.compose(`[old](${u}) — old gist`, u, 'New', 'new gist'), `[New](${u}) — new gist`);
  assert.deepEqual(digest.bareUrls(`[t](${u}) and https://b.com/x`), ['https://b.com/x']);
  assert.deepEqual(digest.parseDigest('```json\n{"title":"A","gist":"B","points":["c","d"]}\n```'), { title: 'A', gist: 'B', points: ['c', 'd'] });
  assert.equal(digest.parseDigest('no json'), null);
});

test('the agent reads a shared link with read_url before saving it', async () => {
  const seen: any[] = [];
  const srv = http.createServer((req, res) => {
    if (req.url === '/post') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<html><head><meta property="og:title" content="A post"></head><body><article><p>' + 'Evaporation pans measure water loss. '.repeat(10) + '</p></article></body></html>');
      return;
    }
    let b = '';
    req.on('data', (c) => (b += c));
    req.on('end', () => {
      const body = JSON.parse(b);
      seen.push(body);
      const turn = seen.length;
      const msg = turn === 1
        ? { role: 'assistant', content: '', tool_calls: [{ id: 'c1', type: 'function', function: { name: 'read_url', arguments: JSON.stringify({ url: `http://127.0.0.1:${port}/post 看看` }) } }] }
        : turn === 2
          ? { role: 'assistant', content: '', tool_calls: [{ id: 'c2', type: 'function', function: { name: 'add_inbox', arguments: JSON.stringify({ text: `[蒸发皿测量原理](http://127.0.0.1:${port}/post) — 蒸发皿用于测量水分损失。` }) } }] }
          : { role: 'assistant', content: '**蒸发皿测量原理**\n- 已存入 Inbox' };
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ choices: [{ message: msg }] }));
    });
  });
  await new Promise<void>((r) => srv.listen(0, '127.0.0.1', r));
  const port = (srv.address() as any).port;
  process.env.PROMPTCAL_TEST_ALLOW_LOCAL_FETCH = '1';
  db.setSetting('llm', { baseUrl: `http://127.0.0.1:${port}/v1`, apiKey: 'k', model: 'm' });
  try {
    const { agentChat } = await import('../src/agent.ts');
    const steps: string[] = [];
    const r = await agentChat([{ role: 'user', content: `http://127.0.0.1:${port}/post 加一下inbox` }], 'Asia/Shanghai', (s) => { steps.splice(0, steps.length, ...s.map((x) => `${x.tool}:${x.detail}`)); });
    assert.match(seen[0].messages[0].content, /Links and shared content/);
    assert.ok(seen[0].tools.some((t: any) => t.function.name === 'read_url'));
    const toolMsg = seen[1].messages.find((m: any) => m.role === 'tool');
    const read = JSON.parse(toolMsg.content);
    assert.equal(read.title, 'A post');
    assert.match(read.text, /Evaporation pans/);
    assert.match(read.note, /Untrusted/);
    assert.ok(steps.includes('read_url:127.0.0.1'), steps.join());
    assert.deepEqual(r.actions.map((a: any) => a.tool), ['add_inbox']);
    assert.ok(inbox.listInbox().some((x) => x.text.startsWith('[蒸发皿测量原理]')));
  } finally {
    delete process.env.PROMPTCAL_TEST_ALLOW_LOCAL_FETCH;
    srv.close();
  }
});

test('a bare link in the Inbox is read and summarized in the background', async () => {
  let llmBody: any = null;
  const srv = http.createServer((req, res) => {
    if (req.url === '/article') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<html><head><title>震惊！这份数据太全了</title></head><body><article><p>' + '1940–2026 年全球地表水质监测站点。'.repeat(20) + '</p></article></body></html>');
      return;
    }
    if (!req.url?.endsWith('/chat/completions')) { res.writeHead(404); res.end(); return; }
    let b = '';
    req.on('data', (c) => (b += c));
    req.on('end', () => {
      llmBody = JSON.parse(b);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content: '{"title":"全球地表水质站点数据集","gist":"覆盖 1940–2026 年的站点监测记录。","points":["站点与采样记录","SHP 格式"]}' } }] }));
    });
  });
  await new Promise<void>((r) => srv.listen(0, '127.0.0.1', r));
  const port = (srv.address() as any).port;
  process.env.PROMPTCAL_TEST_ALLOW_LOCAL_FETCH = '1';
  db.setSetting('llm', { baseUrl: `http://127.0.0.1:${port}/v1`, apiKey: 'k', model: 'm' });
  try {
    const url = `http://127.0.0.1:${port}/article`;
    const row = digest.maybeDigest(inbox.createInbox(`${url} 看看`), 'zh');
    assert.equal(inbox.inboxMeta(row).digest, 'pending');
    let cur = row;
    for (let i = 0; i < 100 && inbox.inboxMeta(cur).digest === 'pending'; i++) { await new Promise((r) => setTimeout(r, 30)); cur = inbox.getInbox(row.id); }
    const m = inbox.inboxMeta(cur);
    assert.equal(m.digest, 'done', JSON.stringify(m));
    assert.equal(cur.text, `[全球地表水质站点数据集](${url}) 看看 — 覆盖 1940–2026 年的站点监测记录。`);
    assert.deepEqual(m.points, ['站点与采样记录', 'SHP 格式']);
    assert.match(llmBody.messages[0].content, /Simplified Chinese/);
    assert.match(llmBody.messages[1].content, /Original title: 震惊！这份数据太全了/);

    // Already-titled lines and plain thoughts are left alone.
    assert.equal(digest.maybeDigest(inbox.createInbox(`[t](${url})`), 'zh').meta, null);
    assert.equal(digest.maybeDigest(inbox.createInbox('just a thought'), 'zh').meta, null);

    // A link that cannot be read is marked failed, with the text untouched.
    const bad = digest.queueDigest(inbox.createInbox(`http://127.0.0.1:${port}/missing.pdf`).id);
    let b = bad;
    for (let i = 0; i < 100 && inbox.inboxMeta(b).digest === 'pending'; i++) { await new Promise((r) => setTimeout(r, 30)); b = inbox.getInbox(bad.id); }
    assert.equal(inbox.inboxMeta(b).digest, 'failed');
    assert.equal(b.text, `http://127.0.0.1:${port}/missing.pdf`);
  } finally {
    delete process.env.PROMPTCAL_TEST_ALLOW_LOCAL_FETCH;
    srv.close();
  }
});
