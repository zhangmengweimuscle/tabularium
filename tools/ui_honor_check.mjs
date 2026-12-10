// Honors UI check through Chrome DevTools Protocol.
// Prerequisite: test app on 7801 + Chrome on 9225 with the token URL.
import fs from 'node:fs';
import path from 'node:path';

const CDP = process.env.CDP_URL || 'http://127.0.0.1:9225';
const ROOT = process.env.HONOR_ROOT || process.cwd();
const runtime = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/runtime.json'), 'utf8'));
const API = `http://127.0.0.1:${runtime.port}`;
const TOKEN = runtime.token;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function apiGet(pathname) {
  const res = await fetch(API + pathname, { headers: { 'X-Token': TOKEN } });
  return await res.json();
}

let targets = null;
for (let i = 0; i < 60; i++) {
  try {
    targets = await (await fetch(CDP + '/json/list')).json();
    if (targets && targets.some((t) => t.type === 'page' && t.url.indexOf('127.0.0.1') >= 0)) break;
  } catch (err) { /* retry */ }
  await sleep(250);
}
const page = targets.find((t) => t.type === 'page' && t.url.indexOf('127.0.0.1') >= 0);
if (!page) throw new Error('no app page target');

const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((resolve, reject) => {
  ws.addEventListener('open', resolve, { once: true });
  ws.addEventListener('error', reject, { once: true });
});
let seq = 0;
const pending = new Map();
const problems = [];
ws.addEventListener('message', (event) => {
  const msg = JSON.parse(event.data);
  if (msg.id && pending.has(msg.id)) {
    pending.get(msg.id)(msg);
    pending.delete(msg.id);
  }
  if (msg.method === 'Runtime.exceptionThrown') {
    problems.push(msg.params.exceptionDetails.text + ' ' + (msg.params.exceptionDetails.exception?.description || ''));
  }
  if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
    problems.push(msg.params.args.map((a) => a.value || a.description || '').join(' '));
  }
});
function send(method, params = {}) {
  return new Promise((resolve) => {
    const id = ++seq;
    pending.set(id, resolve);
    ws.send(JSON.stringify({ id, method, params }));
  });
}
async function evaluate(expression) {
  const res = await send('Runtime.evaluate', {
    expression, awaitPromise: true, returnByValue: true, userGesture: true
  });
  if (res.result && res.result.exceptionDetails) {
    throw new Error(res.result.exceptionDetails.text + ' :: ' +
      (res.result.exceptionDetails.exception?.description || '') + ' :: ' + expression);
  }
  return res.result && res.result.result ? res.result.result.value : undefined;
}
const checks = [];
function check(name, ok, detail) {
  checks.push({ name, ok: !!ok, detail });
  console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail === undefined ? '' : ' :: ' + detail));
}

await send('Page.navigate', { url: `http://127.0.0.1:${runtime.port}/?t=${TOKEN}` });
await sleep(2200);
for (let i = 0; i < 40; i++) {
  if (await evaluate("!!document.querySelector('.tree-row')")) break;
  await sleep(250);
}

const initial = await evaluate(`(() => ({
  chipVisible: !document.querySelector('#honor-wrap').classList.contains('hidden'),
  chip: document.querySelector('#honor-chip').textContent.trim(),
  seal: document.querySelector('#honor-seal').textContent,
  version: document.querySelector('#version-chip').textContent
}))()`);
console.log('initial:', JSON.stringify(initial));
check('honor chip visible after boot', initial.chipVisible);
check('starts at 未入流 · 典史', initial.chip.indexOf('未入流 · 典史') >= 0, initial.chip);
check('version is v0.4.0', initial.version === 'v0.4.0', initial.version);

await evaluate("document.querySelector('#honor-chip').click()");
await sleep(500);
const pop = await evaluate(`(() => {
  const pop = document.querySelector('#honor-pop');
  const medals = [...pop.querySelectorAll('.honor-medal')];
  return {
    visible: !pop.classList.contains('hidden'),
    rank: pop.querySelector('.honor-rank').textContent,
    season: pop.querySelector('.honor-season').textContent,
    note: pop.querySelector('.honor-note').textContent,
    stats: [...pop.querySelectorAll('.honor-stat')].map(e => e.textContent.trim()),
    medals: medals.length,
    earned: medals.filter(e => !e.classList.contains('locked')).length,
    locked: medals.filter(e => e.classList.contains('locked')).length,
    medalTitle: medals[1] ? medals[1].getAttribute('title') : '',
    hasProgress: !!pop.querySelector('.honor-progress span'),
    text: pop.textContent.slice(0, 500)
  };
})()`);
console.log('popover:', JSON.stringify({ ...pop, text: pop.text.slice(0, 100) }));
check('popover opens', pop.visible);
check('popover shows rank title', pop.rank === '未入流 · 典史', pop.rank);
check('popover shows 90-day season', pop.season.indexOf('还剩 90 天') >= 0, pop.season);
check('9 medals rendered', pop.medals === 9, pop.medals);
check('all medals locked at start', pop.earned === 0 && pop.locked === 9, pop.earned + '/' + pop.locked);
check('progress bar present', pop.hasProgress);
check('medal conditions available', pop.medalTitle.indexOf('本季累计新增 1,000 字') >= 0, pop.medalTitle);

// open the prepared document
for (const dir of ['2026', '2026/Honor项目']) {
  await evaluate(`(() => {
    const child = '${dir === '2026' ? '2026/Honor项目' : '2026/Honor项目/文档.md'}';
    if (!document.querySelector('.tree-row[data-path="' + child + '"]')) {
      const row = document.querySelector('.tree-row[data-path="${dir}"]');
      if (row) row.click();
    }
  })()`);
  await sleep(400);
}
await evaluate("document.querySelector('.tree-row[data-path=\"2026/Honor项目/文档.md\"]').click()");
await sleep(1000);
const opened = await evaluate(`(() => {
  const cm = document.querySelector('.CodeMirror').CodeMirror;
  return { lines: cm.lineCount(), chars: cm.getValue().length, mode: document.querySelector('#st-mode').textContent };
})()`);
check('test document opens', opened.chars > 2000, opened.chars + ' chars');

// Append 1,600 non-space chars and save.
await evaluate(`(() => {
  const cm = document.querySelector('.CodeMirror').CodeMirror;
  cm.setCursor({ line: cm.lineCount(), ch: 0 });
  cm.replaceRange('\\n\\n' + '甲'.repeat(1600), { line: cm.lineCount(), ch: 0 });
  cm.focus();
})()`);
await sleep(300);
await evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true, cancelable: true }))");
await sleep(1200);
await evaluate("document.querySelector('#honor-chip').click()");
await sleep(400);
const afterWrite = await evaluate(`(() => ({
  chip: document.querySelector('#honor-chip').textContent.trim(),
  rank: document.querySelector('#honor-pop .honor-rank').textContent,
  earned: [...document.querySelectorAll('#honor-pop .honor-medal')].filter(e => !e.classList.contains('locked')).map(e => e.textContent.trim()),
  stats: [...document.querySelectorAll('#honor-pop .honor-stat')].map(e => e.textContent.trim()),
  toast: [...document.querySelectorAll('.toast')].map(e => e.textContent)
}))()`);
console.log('after write:', JSON.stringify(afterWrite));
check('promoted to 从九品 · 吏目 after 1,600 chars', afterWrite.chip.indexOf('从九品 · 吏目') >= 0, afterWrite.chip);
check('开卷 and 千字 medals earned', afterWrite.earned.length >= 2, afterWrite.earned.join(' / '));
check('promotion toast appears', afterWrite.toast.some(t => t.indexOf('擢升') >= 0), afterWrite.toast.join(' | '));

// Mark front-matter done and save; should earn 一稿过 + project bonus.
await evaluate(`(() => {
  const cm = document.querySelector('.CodeMirror').CodeMirror;
  const text = cm.getValue().replace('status: doing', 'status: done');
  cm.setValue(text);
  cm.focus();
})()`);
await sleep(300);
await evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true, cancelable: true }))");
await sleep(1200);
await evaluate("document.querySelector('#honor-chip').click()");
await sleep(400);
const afterDone = await evaluate(`(() => ({
  chip: document.querySelector('#honor-chip').textContent.trim(),
  earned: [...document.querySelectorAll('#honor-pop .honor-medal')].filter(e => !e.classList.contains('locked')).map(e => e.textContent.trim()),
  projects: [...document.querySelectorAll('#honor-pop .honor-stat')][2].textContent.trim(),
  medals: [...document.querySelectorAll('#honor-pop .honor-stat')][3].textContent.trim()
}))()`);
console.log('after done:', JSON.stringify(afterDone));
check('project completion promotes to 正九品 · 主簿', afterDone.chip.indexOf('正九品 · 主簿') >= 0, afterDone.chip);
check('一稿过 earned', afterDone.earned.some(t => t.indexOf('一稿过') >= 0), afterDone.earned.join(' / '));

const shot = await send('Page.captureScreenshot', { format: 'png' });
fs.writeFileSync(path.join(ROOT, 'honor-check.png'), Buffer.from(shot.result.data, 'base64'));

const data = await apiGet('/api/honors');
console.log('api honors:', JSON.stringify({
  rank: data.honors.rank,
  season: data.honors.season,
  stats: data.honors.stats,
  earned: data.honors.medals.filter(m => m.earned).map(m => m.id)
}));
check('server rank matches UI', data.honors.rank.label === '正九品' && data.honors.rank.title === '主簿');
check('season is 90 days', data.honors.season.days === 90 && data.honors.season.days_left === 90);
check('server has 3 earned medals', data.honors.medals.filter(m => m.earned).length === 3);
check('server records one project', data.honors.stats.projects === 1);

if (problems.length) {
  console.log('console/runtime errors:');
  problems.slice(0, 10).forEach((p) => console.log('  ' + p));
}
const failed = checks.filter(c => !c.ok);
console.log('SUMMARY', JSON.stringify({ passed: checks.length - failed.length, failed: failed.length, total: checks.length }));
ws.close();
if (failed.length || problems.length) process.exitCode = 1;
