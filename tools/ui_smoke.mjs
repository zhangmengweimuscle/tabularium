// UI smoke test through Chrome DevTools Protocol.
// Prerequisite: Tabularium server running and headless Chrome with --remote-debugging-port=9223.
import fs from 'node:fs';
import path from 'node:path';

const CDP = process.env.CDP_URL || 'http://127.0.0.1:9223';
const ROOT = process.cwd();
const runtime = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/runtime.json'), 'utf8'));
const API = `http://127.0.0.1:${runtime.port}`;
const TOKEN = runtime.token;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function apiGet(p) {
  const res = await fetch(API + p, { headers: { 'X-Token': TOKEN } });
  return await res.json();
}

async function main() {
  let targets = null;
  for (let i = 0; i < 40; i++) {
    try {
      targets = await (await fetch(CDP + '/json/list')).json();
      if (targets && targets.some((t) => t.type === 'page')) break;
    } catch (err) { /* retry */ }
    await sleep(250);
  }
  const page = targets && targets.find((t) => t.type === 'page');
  if (!page) throw new Error('no CDP page target');

  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', reject, { once: true });
  });

  let seq = 0;
  const pending = new Map();
  ws.addEventListener('message', (event) => {
    const msg = JSON.parse(event.data);
    if (msg.id && pending.has(msg.id)) {
      pending.get(msg.id)(msg);
      pending.delete(msg.id);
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
      throw new Error(res.result.exceptionDetails.text + ' :: ' + expression);
    }
    return res.result && res.result.result ? res.result.result.value : undefined;
  }

  // wait for the tree
  for (let i = 0; i < 40; i++) {
    const ready = await evaluate("!!document.querySelector('#tree .tree-row')");
    if (ready) break;
    await sleep(250);
  }

  const workspace = await evaluate("document.querySelector('#workspace-name').textContent");
  console.log('workspace label:', workspace);

  await evaluate("document.querySelector('.tree-row[data-path=\"2026\"]').click()");
  await sleep(700);
  const expanded = await evaluate("!!document.querySelector('.tree-row[data-path=\"2026/订单口径\"]')");
  console.log('2026 expanded:', expanded);

  await evaluate("document.querySelector('.tree-row[data-path=\"2026/订单口径\"]').click()");
  await sleep(700);
  const rowCount = await evaluate("document.querySelectorAll('.tree-row').length");
  console.log('visible tree rows:', rowCount);

  await evaluate("document.querySelector('.tree-row[data-path=\"2026/订单口径/2026-02-11_订单核对.md\"]').click()");
  await sleep(900);
  const tabCount = await evaluate("document.querySelectorAll('.tab').length");
  const editorLen = await evaluate("document.querySelector('.CodeMirror').CodeMirror.getValue().length");
  console.log('tabs:', tabCount, 'editor chars:', editorLen);

  // edit + save
  await evaluate(`(() => {
    const cm = document.querySelector('.CodeMirror').CodeMirror;
    cm.replaceRange('\\n<!-- smoke -->', { line: cm.lineCount(), ch: 0 });
    cm.focus();
  })()`);
  await sleep(300);
  const dirty = await evaluate("document.querySelector('#st-dirty').textContent");
  console.log('dirty after edit:', dirty);
  await evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true, cancelable: true }))");
  await sleep(900);
  const saved = await evaluate("document.querySelector('#st-dirty').textContent");
  console.log('after save:', saved);

  const file = await apiGet('/api/file?path=' + encodeURIComponent('2026/订单口径/2026-02-11_订单核对.md'));
  console.log('saved to disk contains smoke:', file.file.text.indexOf('<!-- smoke -->') >= 0);

  // quick open
  await evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'p', ctrlKey: true, bubbles: true, cancelable: true }))");
  await sleep(700);
  const quickRows = await evaluate("document.querySelectorAll('#quick-list .quick-row').length");
  console.log('quick open rows:', quickRows);
  await evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))");
  await sleep(200);

  // screenshot
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  const out = path.join(ROOT, 'data', 'ui-smoke.png');
  fs.writeFileSync(out, Buffer.from(shot.result.data, 'base64'));
  console.log('screenshot:', out);

  ws.close();
}

main().catch((err) => {
  console.error('SMOKE FAILED:', err.message);
  process.exitCode = 1;
});
