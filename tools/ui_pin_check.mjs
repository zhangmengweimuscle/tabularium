// Pinned top requirements UI check through Chrome DevTools Protocol.
// Test app must be running with its data/runtime.json and Chrome on CDP_URL.
import fs from 'node:fs';
import path from 'node:path';

const CDP = process.env.CDP_URL || 'http://127.0.0.1:9223';
const ROOT = process.env.PIN_ROOT || process.cwd();
const runtime = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/runtime.json'), 'utf8'));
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
    expression,
    awaitPromise: true,
    returnByValue: true,
    userGesture: true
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
await sleep(1800);
await evaluate("new Promise(r => setTimeout(r, 500))");
for (let i = 0; i < 40; i++) {
  if (await evaluate("!!document.querySelector('.tree-row')")) break;
  await sleep(250);
}

const target = '2026/Pin项目/长需求.md';
async function reveal(filePath) {
  const parts = filePath.split('/');
  for (let i = 1; i < parts.length; i++) {
    const dir = parts.slice(0, i).join('/');
    const child = parts.slice(0, i + 1).join('/');
    await evaluate(`(() => {
      if (document.querySelector('.tree-row[data-path="${child}"]')) return;
      const row = document.querySelector('.tree-row[data-path="${dir}"]');
      if (row) row.click();
    })()`);
    await sleep(500);
  }
}
await reveal(target);
const opened = await evaluate(`(() => {
  const row = document.querySelector('.tree-row[data-path="${target}"]');
  if (!row) return false;
  row.click();
  return true;
})()`);
check('open long Markdown from tree', opened);
await sleep(1200);
const initialPinText = await evaluate("document.querySelector('#pin-btn').textContent");
if (initialPinText !== '钉住需求') {
  await evaluate("document.querySelector('#pin-btn').click()");
  await sleep(400);
}

const base = await evaluate(`(() => {
  const cm = document.querySelector('.CodeMirror').CodeMirror;
  return {
    chars: cm.getValue().length,
    lines: cm.lineCount(),
    pinVisible: !document.querySelector('#pin-pane').classList.contains('hidden'),
    pinBtnHidden: document.querySelector('#pin-btn').classList.contains('hidden'),
    pinBtnText: document.querySelector('#pin-btn').textContent,
    meta: document.querySelector('#pin-meta').textContent,
    pinHeight: document.querySelector('#pin-pane').getBoundingClientRect().height,
    splitHeight: document.querySelector('.editor-split').getBoundingClientRect().height,
    areaHeight: document.querySelector('#editor-area').getBoundingClientRect().height
  };
})()`);
console.log('initial:', JSON.stringify(base));
check('long file loaded', base.lines > 2000, base.lines + ' lines');
check('pin button visible for Markdown', !base.pinBtnHidden);
check('pin panel off by default', !base.pinVisible && base.pinBtnText === '钉住需求');

await evaluate("document.querySelector('#pin-btn').click()");
await sleep(700);
const pinned = await evaluate(`(() => {
  const cm = document.querySelector('.CodeMirror').CodeMirror;
  const pane = document.querySelector('#pin-pane');
  const body = document.querySelector('#pin-body');
  return {
    visible: !pane.classList.contains('hidden'),
    text: document.querySelector('#pin-btn').textContent,
    meta: document.querySelector('#pin-meta').textContent,
    headings: [...body.querySelectorAll('h1,h2,h3')].slice(0, 5).map(e => e.textContent),
    tableRows: body.querySelectorAll('table tbody tr').length,
    checkboxCount: body.querySelectorAll('input[type=checkbox]').length,
    bodyText: body.textContent.slice(0, 500),
    hasSql: body.textContent.indexOf('select store_code') >= 0,
    paneH: pane.getBoundingClientRect().height,
    splitH: document.querySelector('.editor-split').getBoundingClientRect().height,
    areaH: document.querySelector('#editor-area').getBoundingClientRect().height,
    firstLine: cm.getLine(0),
    scrollTop: body.scrollTop
  };
})()`);
console.log('pinned:', JSON.stringify({ ...pinned, bodyText: pinned.bodyText.slice(0, 80) }));
check('pin panel visible after click', pinned.visible);
check('pin button active text', pinned.text === '已钉住', pinned.text);
check('requirements rendered', pinned.headings.indexOf('需求：订单口径核对') >= 0, pinned.headings.join(' / '));
check('requirement table rendered', pinned.tableRows >= 2, pinned.tableRows);
check('task checkboxes rendered', pinned.checkboxCount >= 3, pinned.checkboxCount);
check('SQL block excluded from pin', !pinned.hasSql);
check('panel + editor fills area', Math.abs(pinned.paneH + pinned.splitH - pinned.areaH) < 2,
  pinned.paneH + ' + ' + pinned.splitH + ' vs ' + pinned.areaH);

// scroll the editor deep into the file; panel must stay put
console.log('before scroll pane?', await evaluate("!!document.querySelector('#pin-pane')"));
await evaluate(`(() => {
  const cm = document.querySelector('.CodeMirror').CodeMirror;
  cm.scrollTo(null, cm.heightAtLine(1500, 'local'));
  cm.focus();
})()`);
await sleep(500);
const scrolled = await evaluate(`(() => {
  const cm = document.querySelector('.CodeMirror').CodeMirror;
  const pane = document.querySelector('#pin-pane');
  const body = document.querySelector('#pin-body');
  if (!pane || !body) return { missing: true, url: location.href, html: document.documentElement.outerHTML.slice(0, 200) };
  const r = pane.getBoundingClientRect();
  return {
    topLine: cm.lineAtHeight(cm.getScrollInfo().top, 'local'),
    paneVisible: !pane.classList.contains('hidden'),
    paneTop: Math.round(r.top),
    paneH: Math.round(r.height),
    pinScrollTop: body.scrollTop,
    toolbarTop: Math.round(document.querySelector('.titlebar').getBoundingClientRect().top),
    splitTop: Math.round(document.querySelector('.editor-split').getBoundingClientRect().top)
  };
})()`);
console.log('after editor scroll:', JSON.stringify(scrolled));
if (scrolled.missing) throw new Error('pin pane vanished: ' + JSON.stringify(scrolled));
check('editor scrolled deep', scrolled.topLine > 1000, scrolled.topLine);
check('panel still visible while editing lower lines', scrolled.paneVisible && scrolled.paneH > 100);
check('panel sticks under toolbar', scrolled.paneTop >= scrolled.toolbarTop);
check('split starts below panel', scrolled.splitTop >= scrolled.paneTop + scrolled.paneH - 1);

// panel has its own scroll, does not move with editor
await evaluate("document.querySelector('#pin-body').scrollTop = 40");
await evaluate(`(() => {
  const cm = document.querySelector('.CodeMirror').CodeMirror;
  cm.scrollTo(null, cm.heightAtLine(2200, 'local'));
})()`);
await sleep(300);
const ownScroll = await evaluate("document.querySelector('#pin-body').scrollTop");
check('pin panel scroll is independent', ownScroll >= 30, ownScroll);

// expand
await evaluate("document.querySelector('#pin-size').click()");
await sleep(400);
const expanded = await evaluate(`(() => ({
  h: document.querySelector('#pin-pane').getBoundingClientRect().height,
  text: document.querySelector('#pin-size').textContent,
  cls: document.querySelector('#pin-pane').className
}))()`);
console.log('expanded:', JSON.stringify(expanded));
check('expand increases panel height', expanded.h > 240, expanded.h);
check('expand button switches to collapse', expanded.text === '收起', expanded.text);

// edit near top: panel content updates and does not steal editor focus
await evaluate(`(() => {
  const cm = document.querySelector('.CodeMirror').CodeMirror;
  cm.setCursor({ line: 5, ch: 0 });
  cm.replaceRange('\\n新增口径说明：测试钉住实时更新。\\n', { line: 5, ch: 0 });
  cm.focus();
})()`);
await sleep(800);
const edited = await evaluate(`(() => ({
  focused: document.querySelector('.CodeMirror').CodeMirror.hasFocus(),
  contains: document.querySelector('#pin-body').textContent.indexOf('测试钉住实时更新') >= 0,
  dirty: document.querySelector('#st-dirty').textContent
}))()`);
console.log('after edit:', JSON.stringify(edited));
check('editor keeps focus while panel updates', edited.focused);
check('pinned content updates after edit', edited.contains);
check('edit still marks file dirty', edited.dirty.indexOf('未保存') >= 0, edited.dirty);

// non-Markdown tab hides button and panel
const sqlPath = '2026/Pin项目/测试.sql';
await evaluate(`document.querySelector('#refresh-btn').click()`);
await sleep(800);
await reveal(sqlPath);
await evaluate(`(() => {
  const row = document.querySelector('.tree-row[data-path="${sqlPath}"]');
  if (row) row.click();
})()`);
await sleep(700);
const sqlState = await evaluate(`(() => ({
  pinHidden: document.querySelector('#pin-btn').classList.contains('hidden'),
  paneHidden: document.querySelector('#pin-pane').classList.contains('hidden'),
  mode: document.querySelector('#st-mode').textContent
}))()`);
console.log('sql tab:', JSON.stringify(sqlState));
check('pin button hidden on SQL tab', sqlState.pinHidden);
check('pin panel hidden on SQL tab', sqlState.paneHidden);
check('SQL mode active', sqlState.mode === 'SQL', sqlState.mode);

// back to MD and close pin
await reveal(target);
await evaluate(`document.querySelector('.tree-row[data-path="${target}"]').click()`);
await sleep(600);
await evaluate("document.querySelector('#pin-close').click()");
await sleep(500);
const closed = await evaluate(`(() => ({
  visible: !document.querySelector('#pin-pane').classList.contains('hidden'),
  text: document.querySelector('#pin-btn').textContent,
  splitH: document.querySelector('.editor-split').getBoundingClientRect().height,
  areaH: document.querySelector('#editor-area').getBoundingClientRect().height
}))()`);
console.log('closed:', JSON.stringify(closed));
check('close hides pin panel', !closed.visible);
check('pin button returns to idle text', closed.text === '钉住需求', closed.text);
check('editor expands after close', Math.abs(closed.splitH - closed.areaH) < 2,
  closed.splitH + ' vs ' + closed.areaH);

// persist: pin on, reload, panel should return
await evaluate("document.querySelector('#pin-btn').click()");
await sleep(900);
const saved = await evaluate(`fetch('/api/bootstrap', { headers: { 'X-Token': '${TOKEN}' } }).then(r => r.json()).then(x => x.config.pin_top)`);
check('pin state saved to config', saved === true, saved);
await send('Page.reload', { ignoreCache: true });
await sleep(2200);
const reloaded = await evaluate(`(() => ({
  pinVisible: !document.querySelector('#pin-pane').classList.contains('hidden'),
  pinText: document.querySelector('#pin-btn').textContent,
  lines: document.querySelector('.CodeMirror') ? document.querySelector('.CodeMirror').CodeMirror.lineCount() : 0,
  meta: document.querySelector('#pin-meta').textContent
}))()`);
console.log('after reload:', JSON.stringify(reloaded));
check('pin restored after reload', reloaded.pinVisible && reloaded.pinText === '已钉住');
check('file restored after reload', reloaded.lines > 2000, reloaded.lines);

// guide hides editor, returning restores pinned panel and editor focus
await evaluate("document.querySelector('#guide-btn').click()");
await sleep(500);
const guided = await evaluate(`(() => ({
  welcome: !document.querySelector('#welcome').classList.contains('hidden'),
  editor: !document.querySelector('#editor-area').classList.contains('hidden'),
  pinBtn: !document.querySelector('#pin-btn').classList.contains('hidden')
}))()`);
check('guide opens without losing file', guided.welcome && !guided.editor);
check('pin button hidden on guide', !guided.pinBtn);
await evaluate("document.querySelector('#welcome-back').click()");
await sleep(600);
const returned = await evaluate(`(() => ({
  editor: !document.querySelector('#editor-area').classList.contains('hidden'),
  pin: !document.querySelector('#pin-pane').classList.contains('hidden'),
  focused: document.querySelector('.CodeMirror').CodeMirror.hasFocus()
}))()`);
console.log('returned from guide:', JSON.stringify(returned));
check('return from guide restores pin panel', returned.editor && returned.pin);
check('return from guide restores editor focus', returned.focused);

// split preview with pinned panel above both panes
await evaluate("document.querySelector('#view-btn').click()");
await sleep(800);
const split = await evaluate(`(() => {
  const pin = document.querySelector('#pin-pane').getBoundingClientRect();
  const preview = document.querySelector('#preview-pane');
  const splitBox = document.querySelector('.editor-split').getBoundingClientRect();
  return {
    previewVisible: !preview.classList.contains('hidden'),
    pinVisible: !document.querySelector('#pin-pane').classList.contains('hidden'),
    pinBottom: Math.round(pin.bottom),
    splitTop: Math.round(splitBox.top),
    previewHeight: Math.round(preview.getBoundingClientRect().height),
    splitHeight: Math.round(splitBox.height)
  };
})()`);
console.log('split:', JSON.stringify(split));
check('split preview visible with pin', split.previewVisible && split.pinVisible);
check('split starts below pinned panel', split.splitTop >= split.pinBottom - 1);
check('preview fills split height', Math.abs(split.previewHeight - split.splitHeight) < 2,
  split.previewHeight + ' vs ' + split.splitHeight);

// light theme screenshot of the pinned split
await evaluate("document.querySelector('#theme-btn').click()");
await sleep(700);
const lightShot = await send('Page.captureScreenshot', { format: 'png' });
fs.writeFileSync(path.join(ROOT, 'pin-light-split.png'), Buffer.from(lightShot.result.data, 'base64'));

const shot = await send('Page.captureScreenshot', { format: 'png' });
const out = path.join(ROOT, 'pin-check.png');
fs.writeFileSync(out, Buffer.from(shot.result.data, 'base64'));
console.log('screenshot:', out);

if (problems.length) {
  console.log('console/runtime errors:');
  problems.slice(0, 10).forEach((p) => console.log('  ' + p));
}
const failed = checks.filter((c) => !c.ok);
console.log('SUMMARY', JSON.stringify({ passed: checks.length - failed.length, failed: failed.length, total: checks.length }));
ws.close();
if (failed.length || problems.length) process.exitCode = 1;
