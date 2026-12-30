// Dependency-free functional checks using Node 24 and an installed Chrome/Edge.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const browserPath = process.env.CHROME_PATH || [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
].find(p => fs.existsSync(p));
const base = process.env.ENGRAM_URL || 'http://127.0.0.1:8765';
const delay = ms => new Promise(r => setTimeout(r, ms));
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'engram-smoke-'));
let browser, socket;
async function main() {
  assert(browserPath, 'Set CHROME_PATH to an installed Chromium browser');
  assert.equal((await fetch(`${base}/index.html`)).status, 200);
  browser = spawn(browserPath, ['--headless=new', '--remote-debugging-port=0',
    `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', 'about:blank'],
    { windowsHide: true, stdio: 'ignore' });
  const portFile = path.join(profile, 'DevToolsActivePort');
  for (let i = 0; i < 100 && !fs.existsSync(portFile); i++) await delay(100);
  assert(fs.existsSync(portFile), 'Browser debugging endpoint started');
  const port = fs.readFileSync(portFile, 'utf8').split('\n')[0];
  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  socket = new WebSocket(targets.find(t => t.type === 'page').webSocketDebuggerUrl);
  await once(socket, 'open');
  let sequence = 0;
  const pending = new Map(), errors = [];
  socket.addEventListener('message', event => {
    const result = JSON.parse(event.data);
    if (result.id) {
      const waiter = pending.get(result.id);
      if (!waiter) return;
      pending.delete(result.id);
      result.error ? waiter.reject(new Error(JSON.stringify(result.error))) : waiter.resolve(result.result);
    }
    if (result.method === 'Runtime.exceptionThrown') errors.push(result.params.exceptionDetails.text);
  });
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++sequence;
    const timer = setTimeout(() => { pending.delete(id); reject(new Error(`Timeout: ${method}`)); }, 10000);
    pending.set(id, { resolve: r => { clearTimeout(timer); resolve(r); }, reject: e => { clearTimeout(timer); reject(e); } });
    socket.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async expression => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true });
    if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails));
    return r.result.value;
  };
  const check = async (label, expression) => {
    assert.equal(await evaluate(expression), true, label);
    console.log(`PASS ${label}`);
  };
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Page.addScriptToEvaluateOnNewDocument', { source:
    'window.testAlerts=[];window.alert=m=>testAlerts.push(m);window.confirm=()=>true;' });
  const navigate = async () => {
    await send('Page.navigate', { url: `${base}/index.html` });
    for (let i = 0; i < 100; i++) {
      if (await evaluate("document.querySelector('#cards article')!==null")) return;
      await delay(50);
    }
    throw new Error('Application did not render');
  };
  await navigate();
  await check('sample library renders three sessions', "document.querySelectorAll('#cards article').length===3 && document.querySelector('#statusline').textContent==='WEB · LOCAL'");
  await check('keyword search matches all terms', "document.querySelector('#find').value='cookie login';document.querySelector('#find').dispatchEvent(new Event('input'));document.querySelectorAll('#cards article').length===1");
  await check('search empty state', "document.querySelector('#find').value='no-such-memory';document.querySelector('#find').dispatchEvent(new Event('input'));document.querySelector('#cards').textContent.includes('No matching sessions')");
  await check('oldest-first ordering', "document.querySelector('#demo').click();document.querySelector('#order').selectedIndex=1;document.querySelector('#order').dispatchEvent(new Event('change'));document.querySelector('#cards h2').textContent==='Design the project gallery'");
  await check('review opens dialog with source links', "document.querySelector('#cards button').click();document.querySelector('#box').open && document.querySelectorAll('#body a').length===1");
  await evaluate("document.querySelector('#closebox').click();document.querySelector('#add').click();document.querySelector('#save').click()");
  await check('required fields rejected', 'testAlerts.length===1 && document.querySelector("#box").open');
  for (const url of ['javascript:alert(1)', 'https://user:password@example.org']) {
    await evaluate(`document.querySelector('#task').value='Smoke session';document.querySelector('#links').value=${JSON.stringify(url)};document.querySelector('#save').click()`);
  }
  await check('unsafe schemes and embedded credentials rejected', 'testAlerts.length===3 && !localStorage.getItem("engram")');
  await evaluate(`document.querySelector('#task').value='<img src=x onerror=alert(1)>';document.querySelector('#notes').value='Resume synthetic test';document.querySelector('#links').value=${JSON.stringify(`${base}/index.html?smoke=selected\n${base}/index.html?smoke=unchecked\n${base}/index.html?smoke=selected`)};document.querySelector('#save').click()`);
  await check('save, deduplication and HTML escaping', "JSON.parse(localStorage.engram)[0].urls.length===2 && document.querySelectorAll('#cards article').length===1 && document.querySelector('#cards h2').textContent==='<img src=x onerror=alert(1)>' && !document.querySelector('#cards h2 img')");
  await navigate();
  await check('saved session survives reload', "document.querySelectorAll('#cards article').length===1 && document.querySelector('#mine').classList.contains('active')");
  await evaluate("document.querySelector('#cards button').click();document.querySelectorAll('#body input')[1].checked=false;document.querySelector('#resume').click()");
  await delay(300);
  const opened = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  assert(opened.some(t => t.url === `${base}/index.html?smoke=selected`));
  assert(!opened.some(t => t.url === `${base}/index.html?smoke=unchecked`));
  console.log('PASS reopen only selected tab (local test URL)');
  await check('delete session updates storage and empty state', "document.querySelector('#closebox').click();document.querySelectorAll('#cards button')[1].click();JSON.parse(localStorage.engram).length===0 && document.querySelector('#cards').textContent.includes('No matching sessions')");
  for (const raw of ['{broken', '{}', '[{"title":"broken"}]', '[{"title":"bad","note":"","urls":["javascript:alert(1)"],"time":1}]']) {
    await evaluate(`localStorage.engram=${JSON.stringify(raw)}`);
    await navigate();
    await check('invalid storage recovers without modifying original: ' + raw, `testAlerts.length===1 && localStorage.engram===${JSON.stringify(raw)} && document.querySelectorAll('#cards article').length===3`);
  }
  await evaluate("localStorage.clear()");
  await navigate();
  await evaluate("document.querySelector('#add').click();document.querySelector('#task').value='Quota test';document.querySelector('#links').value='https://example.org'");
  // Fill real storage in this disposable profile, reducing chunks until full.
  await evaluate("let chunk=1024*1024,n=0;while(chunk>=1){try{localStorage['fill'+n]='x'.repeat(chunk);n++}catch{chunk=Math.floor(chunk/2)}};document.querySelector('#save').click()");
  await check('storage failure leaves save dialog open', 'testAlerts.some(m=>m.includes("Storage full")) && document.querySelector("#box").open');
  assert.deepEqual(errors, [], 'No uncaught browser exceptions');
  console.log('PASS no uncaught browser exceptions');
  await send('Browser.close').catch(() => {});
}
main().catch(e => { console.error(e); process.exitCode = 1; }).finally(async () => {
  socket?.close();
  if (browser && browser.exitCode === null) browser.kill();
  await delay(500);
  try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
  catch { console.warn(`Temporary browser profile remains at ${profile}`); }
});
