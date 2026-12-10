// Weekly review UI check through Chrome DevTools Protocol.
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
const waitFor = async (expr, timeout = 8000) => {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    if (await evaluate(expr)) return true;
    await sleep(200);
  }
  return false;
};

await send('Runtime.enable');
if (!await waitFor("document.querySelector('#workspace-name') && document.querySelector('#workspace-name').textContent === 'demo'")) {
  throw new Error('demo workspace is not open');
}
await evaluate("document.querySelector('#weekly-btn').click()");
if (!await waitFor("document.querySelector('#weekly-label') && !document.querySelector('#weekly-label').textContent.includes('读取中')")) {
  throw new Error('weekly data did not load');
}
const label = await evaluate("document.querySelector('#weekly-label').textContent");
const stats = await evaluate("document.querySelectorAll('#weekly-stats .weekly-stat').length");
const days = await evaluate("document.querySelectorAll('#weekly-days .weekly-day').length");
const report = await evaluate("document.querySelector('#weekly-report').value");
if (stats !== 4 || days !== 7) throw new Error('weekly layout is incomplete');
if (!report || !report.startsWith('#')) throw new Error('weekly markdown is empty');
if (!await evaluate("document.querySelector('#weekly-next').disabled")) throw new Error('next week should be disabled');
await evaluate("document.querySelector('#weekly-prev').click()");
if (!await waitFor("!document.querySelector('#weekly-next').disabled")) throw new Error('previous week did not load');
await evaluate("document.querySelector('#weekly-next').click()");
if (!await waitFor("document.querySelector('#weekly-next').disabled")) throw new Error('current week did not restore');
await evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))");
if (!await waitFor("document.querySelector('#modal-root').classList.contains('hidden')")) throw new Error('weekly modal did not close');
console.log('week:', label, 'stats:', stats, 'days:', days, 'report chars:', report.length);
console.log('problems:', JSON.stringify(problems));
ws.close();
