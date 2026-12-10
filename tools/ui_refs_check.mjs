// Table-reference UI check through Chrome DevTools Protocol.
// Prerequisite: demo workspace open, app server running, Chrome with
// --remote-debugging-port=9223.
const CDP = process.env.CDP_URL || 'http://127.0.0.1:9223';
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

let targets = null;
for (let i = 0; i < 40; i++) {
  try {
    targets = await (await fetch(CDP + '/json/list')).json();
    if (targets && targets.some((t) => t.type === 'page')) break;
  } catch (err) { /* retry */ }
  await sleep(250);
}
const page = targets.find((t) => t.type === 'page');
if (!page) throw new Error('no CDP page target');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((resolve, reject) => {
  ws.addEventListener('open', resolve, { once: true });
  ws.addEventListener('error', reject, { once: true });
});
let seq = 0;
const pending = new Map();
const problems = [];
ws.addEventListener('message', (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
  if (msg.method === 'Runtime.exceptionThrown') problems.push(msg.params.exceptionDetails.text);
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
const waitFor = async (expr, timeout = 12000) => {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    if (await evaluate(expr)) return true;
    await sleep(250);
  }
  return false;
};

await send('Runtime.enable');
if (!await waitFor("document.querySelector('#workspace-name') && document.querySelector('#workspace-name').textContent === 'demo'")) {
  throw new Error('demo workspace is not open');
}
await evaluate("document.querySelector('#side-refs-btn').click()");
if (!await waitFor("document.querySelector('#refs-index').textContent.includes('索引就绪')")) {
  throw new Error('index did not become ready: ' + await evaluate("document.querySelector('#refs-index').textContent"));
}
await evaluate("(() => { const i = document.querySelector('#refs-input'); i.value = 'ORD_ORDER'; i.dispatchEvent(new Event('input', { bubbles: true })); })()");
if (!await waitFor("document.querySelectorAll('#refs-results .ref-result').length >= 2")) {
  throw new Error('ORD_ORDER references not rendered');
}
const count = await evaluate("document.querySelectorAll('#refs-results .ref-result').length");
const dialects = await evaluate("Array.from(document.querySelectorAll('#refs-results .ref-badge')).map(x => x.textContent)");
await evaluate("document.querySelectorAll('#refs-results .ref-result')[1].click()");
if (!await waitFor("document.querySelector('.tab.active') && document.querySelector('.tab.active .tab-name').textContent.includes('2026-02-11')")) {
  throw new Error('clicking a reference did not open the target file');
}
const cursor = await evaluate("document.querySelector('.CodeMirror').CodeMirror.getCursor().line");
if (cursor !== 7) throw new Error('reference jump landed on line ' + cursor + ', expected 7');
console.log('refs:', count, 'dialects:', dialects.join(' / '), 'jumped line:', cursor + 1);
console.log('problems:', JSON.stringify(problems));
ws.close();
