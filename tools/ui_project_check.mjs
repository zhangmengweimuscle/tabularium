// Project dossier UI check through Chrome DevTools Protocol.
import fs from 'node:fs';
import path from 'node:path';

const CDP = process.env.CDP_URL || 'http://127.0.0.1:9231';
const ROOT = process.env.PROJECT_ROOT || process.cwd();
const runtime = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/runtime.json'), 'utf8'));
const API = `http://127.0.0.1:${runtime.port}`;
const TOKEN = runtime.token;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

let targets = null;
for (let i = 0; i < 60; i++) {
  try {
    targets = await (await fetch(CDP + '/json/list')).json();
    if (targets && targets.some((t) => t.type === 'page' && t.url.indexOf('127.0.0.1') >= 0)) break;
  } catch (err) { /* retry */ }
  await sleep(250);
}
const page = targets.find((t) => t.type === 'page' && t.url.indexOf('127.0.0.1') >= 0);
if (!page) throw new Error('no app page');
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
await sleep(2000);
for (let i = 0; i < 40; i++) {
  if (await evaluate("!!document.querySelector('.tree-row')")) break;
  await sleep(250);
}
// expand the fixture
for (const dir of ['2026', '2026/ProjectA']) {
  await evaluate(`(() => {
    const child = '${dir === '2026' ? '2026/ProjectA' : '2026/ProjectA/主文档.md'}';
    if (!document.querySelector('.tree-row[data-path="' + child + '"]')) {
      const row = document.querySelector('.tree-row[data-path="${dir}"]');
      if (row) row.click();
    }
  })()`);
  await sleep(450);
}
await evaluate("document.querySelector('.tree-row[data-path=\"2026/ProjectA/主文档.md\"]').click()");
await sleep(1100);

const initial = await evaluate(`(() => ({
  chipHidden: document.querySelector('#project-wrap').classList.contains('hidden'),
  chip: document.querySelector('#project-chip').textContent.trim(),
  honor: document.querySelector('#honor-chip').textContent.trim()
}))()`);
console.log('initial:', JSON.stringify(initial));
check('project chip appears for project file', !initial.chipHidden);
check('project starts at 2/4', initial.chip.indexOf('卷宗 2/4') >= 0, initial.chip);

await evaluate("document.querySelector('#project-chip').click()");
await sleep(500);
const pop = await evaluate(`(() => {
  const p = document.querySelector('#project-pop');
  return {
    visible: !p.classList.contains('hidden'),
    title: p.querySelector('.honor-rank') ? p.querySelector('.honor-rank').textContent : '',
    checks: [...p.querySelectorAll('.project-check')].map(e => e.className + '|' + e.innerText.replace(/\\n/g, ' ')),
    disabled: !!(p.querySelector('[data-project-close]') || {}).disabled,
    action: p.querySelector('[data-project-close]') ? p.querySelector('[data-project-close]').textContent : '',
    sealFont: getComputedStyle(p.querySelector('.honor-big-seal')).fontFamily,
    rankSeal: p.querySelector('.honor-big-seal').textContent
  };
})()`);
console.log('pop:', JSON.stringify(pop));
check('project popover opens', pop.visible);
check('project title shown', pop.title === 'ProjectA', pop.title);
check('four checks rendered', pop.checks.length === 4, pop.checks.join(' / '));
check('only two checks are ok', pop.checks.filter(x => x.indexOf('project-check done') === 0).length === 2);
check('close button disabled at 2/4', pop.disabled, pop.action);
check('project seal is a character seal', pop.rankSeal === '卷', pop.rankSeal);
check('project seal uses calligraphy', pop.sealFont.indexOf('KaiTi') >= 0, pop.sealFont);

// mark done and save
await evaluate(`(() => {
  const cm = document.querySelector('.CodeMirror').CodeMirror;
  cm.setValue(cm.getValue().replace('status: doing', 'status: done'));
  cm.focus();
})()`);
await sleep(250);
await evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true, cancelable: true }))");
await sleep(1100);
const afterDone = await evaluate(`(() => ({
  chip: document.querySelector('#project-chip').textContent.trim(),
  disabled: !!(document.querySelector('[data-project-close]') || {}).disabled,
  doneRows: [...document.querySelectorAll('#project-pop .project-check.done')].length
}))()`);
console.log('after done:', JSON.stringify(afterDone));
check('project advances to 3/4', afterDone.chip.indexOf('卷宗 3/4') >= 0, afterDone.chip);
check('close button enabled at 3/4', !afterDone.disabled);
check('three checks are done', afterDone.doneRows === 3, afterDone.doneRows);

// close project
await evaluate("document.querySelector('[data-project-close]').click()");
await sleep(500);
const modal = await evaluate("({title:document.querySelector('#modal-root .modal-title')?.textContent, visible:!document.querySelector('#modal-root').classList.contains('hidden')})");
console.log('modal:', JSON.stringify(modal));
check('confirmation appears', modal.visible);
await evaluate("document.querySelector('#prompt-ok').click()");
await sleep(900);
const closed = await evaluate(`(() => ({
  chip: document.querySelector('#project-chip').textContent.trim(),
  stamp: !!document.querySelector('#project-pop .project-stamp'),
  doneRows: [...document.querySelectorAll('#project-pop .project-check.done')].length,
  closeBtn: !!document.querySelector('[data-project-close]')
}))()`);
console.log('closed:', JSON.stringify(closed));
check('project advances to 4/4', closed.chip.indexOf('卷宗 4/4') >= 0, closed.chip);
check('closed stamp appears', closed.stamp);
check('all four checks done', closed.doneRows === 4);
check('close action disappears', !closed.closeBtn);

const data = await (await fetch(API + '/api/honors/project?path=' + encodeURIComponent('2026/ProjectA/主文档.md'), {
  headers: { 'X-Token': TOKEN }
})).json();
console.log('server project:', JSON.stringify(data.project));
check('server project is 4/4', data.project.count === 4);
check('server closure persisted', !!data.project.closed_at);

// narrow statusbar
await send('Emulation.setDeviceMetricsOverride', { width: 900, height: 700, deviceScaleFactor: 1, mobile: false });
await sleep(400);
const narrow = await evaluate(`(() => {
  const sb = document.querySelector('.statusbar'), r = sb.getBoundingClientRect();
  return { w: r.width, h: r.height, scrollW: sb.scrollWidth, scrollH: sb.scrollHeight,
    project: Math.round(document.querySelector('#project-chip').getBoundingClientRect().width),
    path: Math.round(document.querySelector('#st-path').getBoundingClientRect().width) };
})()`);
console.log('narrow:', JSON.stringify(narrow));
check('project chip fits narrow status bar', narrow.w === 900 && narrow.scrollH <= 30, JSON.stringify(narrow));
check('project chip remains visible at 900', narrow.project > 30, narrow.project);
check('path not vertical overflow', narrow.path > 80, narrow.path);
await send('Emulation.clearDeviceMetricsOverride');

const shot = await send('Page.captureScreenshot', { format: 'png' });
fs.writeFileSync(path.join(ROOT, 'project-check.png'), Buffer.from(shot.result.data, 'base64'));
if (problems.length) {
  console.log('console/runtime errors:');
  problems.slice(0, 10).forEach((p) => console.log('  ' + p));
}
const failed = checks.filter(c => !c.ok);
console.log('SUMMARY', JSON.stringify({ passed: checks.length - failed.length, failed: failed.length, total: checks.length }));
ws.close();
if (failed.length || problems.length) process.exitCode = 1;
