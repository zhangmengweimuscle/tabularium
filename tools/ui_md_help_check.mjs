// Markdown cheat-sheet UI check through Chrome DevTools Protocol.
// Prerequisite: app server running and Chrome with --remote-debugging-port=9223.
import fs from 'node:fs';
import path from 'node:path';

const CDP = process.env.CDP_URL || 'http://127.0.0.1:9223';
const ROOT = process.cwd();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let targets = null;
for (let i = 0; i < 40; i++) {
  try {
    targets = await (await fetch(CDP + '/json/list')).json();
    if (targets && targets.some((t) => t.type === 'page')) break;
  } catch (err) { /* retry */ }
  await sleep(250);
}
const page = targets.find((t) => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((res, rej) => {
  ws.addEventListener('open', res, { once: true });
  ws.addEventListener('error', rej, { once: true });
});
let seq = 0;
const pending = new Map();
const problems = [];
ws.addEventListener('message', (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
  if (msg.method === 'Runtime.exceptionThrown') {
    problems.push(msg.params.exceptionDetails.text + ' ' + (msg.params.exceptionDetails.exception?.description || ''));
  }
  if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
    problems.push(msg.params.args.map((a) => a.value || a.description || '').join(' '));
  }
});
const send = (method, params = {}) => new Promise((resolve) => {
  const id = ++seq;
  pending.set(id, resolve);
  ws.send(JSON.stringify({ id, method, params }));
});
const evaluate = async (expr) => {
  const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true, userGesture: true });
  if (r.result && r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.text + ' ' + (r.result.exceptionDetails.exception?.description || ''));
  return r.result.result.value;
};
const shot = async (name) => {
  await sleep(400);
  const r = await send('Page.captureScreenshot', { format: 'png' });
  fs.mkdirSync(path.dirname(path.join(ROOT, name)), { recursive: true });
  fs.writeFileSync(path.join(ROOT, name), Buffer.from(r.result.data, 'base64'));
};
await send('Runtime.enable');

for (let i = 0; i < 40; i++) {
  const ready = await evaluate("document.querySelectorAll('.tree-row').length > 0");
  if (ready) break;
  await sleep(250);
}
const rows = await evaluate("Array.from(document.querySelectorAll('.tree-row')).map(r => r.getAttribute('data-path'))");
console.log('rows:', JSON.stringify(rows));
const target = rows.find((p) => /语法测试\.md$/.test(p));
if (!target) throw new Error('test markdown file not found in tree');
await evaluate(`document.querySelector('.tree-row[data-path="${target.replace(/\\/g, '\\\\')}"]').click()`);
await sleep(900);

console.log('active:', await evaluate("document.querySelector('.tab.active .tab-name')?.textContent"));
console.log('button visible:', await evaluate("!!document.querySelector('#md-help-btn') && getComputedStyle(document.querySelector('#md-help-btn')).display !== 'none'"));
await evaluate("document.querySelector('#md-help-btn').click()");
await sleep(400);
console.log('modal title:', await evaluate("document.querySelector('#modal-root .modal-title')?.textContent"));
console.log('sections:', await evaluate("document.querySelectorAll('#help-list .help-section').length"));
console.log('toc items:', await evaluate("document.querySelectorAll('#help-toc .help-toc-item').length"));
console.log('toc groups:', await evaluate("Array.from(document.querySelectorAll('#help-toc .help-toc-group')).map(g => g.textContent).join(' / ')"));
console.log('active toc:', await evaluate("document.querySelector('#help-toc .help-toc-item.active')?.textContent"));
console.log('filter focused:', await evaluate("document.activeElement && document.activeElement.id"));
await shot('docs/shots/m4-md-help.png');

await evaluate("Array.from(document.querySelectorAll('#help-toc .help-toc-item')).find(b => b.textContent === '表格').click()");
await sleep(900);
console.log('toc jump scrollTop:', await evaluate("document.querySelector('#help-content').scrollTop"));
console.log('toc jump active:', await evaluate("document.querySelector('#help-toc .help-toc-item.active')?.textContent"));

await evaluate(`(() => { const f = document.querySelector('#help-filter'); f.value = '表格'; f.dispatchEvent(new Event('input', { bubbles: true })); })()`);
await sleep(250);
console.log('filtered sections:', await evaluate("document.querySelectorAll('#help-list .help-section').length"));
console.log('filtered toc items:', await evaluate("document.querySelectorAll('#help-toc .help-toc-item').length"));
console.log('filtered title:', await evaluate("document.querySelector('#help-list .help-section h3')?.textContent"));
console.log('filtered insert buttons:', await evaluate("document.querySelectorAll('#help-list .help-insert').length"));
await evaluate("document.querySelector('#help-list .help-insert').click()");
await sleep(500);
console.log('modal closed after insert:', await evaluate("document.querySelector('#modal-root').classList.contains('hidden')"));
console.log('table inserted:', await evaluate("document.querySelector('.CodeMirror').CodeMirror.getValue().includes('| pay_time | 支付时间 |')"));

await evaluate("document.querySelector('#md-help-btn').click()");
await sleep(300);
await evaluate(`(() => { const f = document.querySelector('#help-filter'); f.value = '快捷键'; f.dispatchEvent(new Event('input', { bubbles: true })); })()`);
await sleep(200);
console.log('shortcut sections:', await evaluate("document.querySelectorAll('#help-list .help-section').length"));
console.log('shortcut insert buttons:', await evaluate("document.querySelectorAll('#help-list .help-insert').length"));
await evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))");
await sleep(250);
console.log('esc closed:', await evaluate("document.querySelector('#modal-root').classList.contains('hidden')"));

await evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'F1', bubbles: true, cancelable: true }))");
await sleep(300);
console.log('F1 opened:', await evaluate("document.querySelector('#modal-root .modal-title')?.textContent"));
await evaluate("document.querySelector('#help-done').click()");
await sleep(200);
console.log('done button closed:', await evaluate("document.querySelector('#modal-root').classList.contains('hidden')"));
console.log('problems:', JSON.stringify(problems));
ws.close();
