import fs from 'node:fs';
import path from 'node:path';

const CDP = 'http://127.0.0.1:9223';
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
ws.addEventListener('message', (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
});
const send = (method, params = {}) => new Promise((resolve) => {
  const id = ++seq;
  pending.set(id, resolve);
  ws.send(JSON.stringify({ id, method, params }));
});
const evaluate = async (expr) => {
  const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true, userGesture: true });
  if (r.result && r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.text);
  return r.result.result.value;
};
const shot = async (name) => {
  await sleep(350);
  const r = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(ROOT, 'data', name), Buffer.from(r.result.data, 'base64'));
};

for (let i = 0; i < 40; i++) {
  const ready = await evaluate("!!document.querySelector('#workspace-name') && document.querySelectorAll('.tree-row').length > 0");
  if (ready) break;
  await sleep(250);
}
console.log('workspace:', await evaluate("document.querySelector('#workspace-name').textContent"));
console.log('titlebar workspace width:', await evaluate("document.querySelector('#workspace-btn').getBoundingClientRect().width"));

await evaluate("document.querySelector('#workspace-btn').click()");
await sleep(700);
console.log('path label:', await evaluate("document.querySelector('#ws-path').textContent"));
console.log('browse rows:', await evaluate("document.querySelectorAll('#ws-list .browse-row').length"));
await shot('ui-workspace.png');
await evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))");
await sleep(300);

await evaluate("document.querySelector('#new-file-btn').click()");
await sleep(400);
console.log('prompt title:', await evaluate("document.querySelector('#modal-root .modal-title').textContent"));
await shot('ui-prompt.png');
await evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))");
await sleep(300);

await evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'p', ctrlKey: true, bubbles: true, cancelable: true }))");
await sleep(700);
console.log('quick files:', await evaluate("document.querySelectorAll('#quick-list .quick-row').length"));
await shot('ui-quick.png');
await evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))");
await sleep(300);

await evaluate("document.querySelector('#theme-btn').click()");
await sleep(400);
await shot('ui-dark.png');
ws.close();
console.log('done');
