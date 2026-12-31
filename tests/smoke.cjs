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
  const extension = process.env.ENGRAM_EXTENSION && path.resolve('dist-extension');
  browser = spawn(browserPath, ['--headless=new', '--remote-debugging-port=0',
    ...(extension ? ['--load-extension='+extension,'--disable-extensions-except='+extension] : []),
    `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', 'about:blank'],
    { windowsHide: true, stdio: 'ignore' });
  const portFile = path.join(profile, 'DevToolsActivePort');
  for (let i = 0; i < 100 && !fs.existsSync(portFile); i++) await delay(100);
  assert(fs.existsSync(portFile), 'Browser debugging endpoint started');
  const port = fs.readFileSync(portFile, 'utf8').split('\n')[0];
  const getTargets = async () => (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  let targets = await getTargets();
  if (extension) {
    for (let i=0;i<50 && !targets.some(t=>t.type==='service_worker');i++) {
      await delay(100);
      targets = await getTargets();
    }
  }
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
  const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    const id = ++sequence;
    const timer = setTimeout(() => { pending.delete(id); reject(new Error(`Timeout: ${method}`)); }, 30000);
    pending.set(id, { resolve: r => { clearTimeout(timer); resolve(r); }, reject: e => { clearTimeout(timer); reject(e); } });
    socket.send(JSON.stringify({ id, method, params, sessionId }));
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
  const connected = process.env.ENGRAM_CONNECTED==='1';
  const staticBuild = process.env.ENGRAM_STATIC==='1';
  const liveDisconnect = process.env.ENGRAM_DISCONNECTED==='1';
  const requested = [];
  if (staticBuild) {
    socket.addEventListener('message', event => {
      const message = JSON.parse(event.data);
      if (message.method==='Network.requestWillBeSent') requested.push(message.params.request.url);
      if (message.method==='Network.responseReceived' && message.params.response.status>=400) {
        errors.push(`HTTP ${message.params.response.status} ${message.params.response.url}`);
      }
      if (message.method==='Runtime.consoleAPICalled' && message.params.type==='error') {
        errors.push(message.params.args.map(arg=>arg.value??arg.description).join(' '));
      }
    });
    await send('Network.enable');
  }
  await send('Page.addScriptToEvaluateOnNewDocument', { source:
    'window.testAlerts=[];window.alert=m=>testAlerts.push(m);window.confirm=()=>true;' +
    "const actualFetch=window.fetch;window.fetch=(url,...args)=>String(url).startsWith('/command-runs/')?Promise.resolve(Response.json({items:window.runFixtures||[],total:window.runFixtures?.length||0,skipped:0})):actualFetch(url,...args);" +
    `const caseFetch=window.fetch;window.fetch=async(url,options={})=>{
      if(!String(url).startsWith('/debug-cases')) return caseFetch(url,options);
      let data=JSON.parse(sessionStorage.getItem('test-cases'))||{revision:'0',rows:[]};
      if(options.method==='PUT'){
        const next=JSON.parse(options.body);
        if(next.revision!==data.revision) return new Response(null,{status:409});
        data={revision:crypto.randomUUID(),rows:next.rows};
        sessionStorage.setItem('test-cases',JSON.stringify(data));
      }
      return Response.json(data);
    };` +
    (connected||staticBuild||liveDisconnect?'':"const originalFetch=window.fetch;window.fetch=(url,...args)=>String(url).startsWith('/engine/')?Promise.reject(Error('Offline')):originalFetch(url,...args);") });
  const action = async code => {
    await evaluate(code);
    await delay(65);
  };
  const click = selector => action(`document.querySelector(${JSON.stringify(selector)}).click()`);
  const field = (selector,value) => action(`{
    const el = document.querySelector(${JSON.stringify(selector)});
    const proto = Object.getPrototypeOf(el);
    Object.getOwnPropertyDescriptor(proto,'value').set.call(el,${JSON.stringify(value)});
    el.dispatchEvent(new Event(el.tagName==='SELECT'?'change':'input',{bubbles:true}));
  }`);
  const pick = (selector,label) => click(selector).then(()=>action(`[...document.querySelectorAll('.ui-select-menu [role=option]')].find(o=>o.textContent.trim()===${JSON.stringify(label)}).click()`));
  const route = async path => {
    await action(`location.hash = '${path}'`);
    await delay(150);
  };
  const navigate = async () => {
    const previousDocument = await evaluate('performance.timeOrigin');
    await send('Page.navigate', { url: `${base}/index.html` });
    for (let i = 0; i < 200; i++) {
      if (await evaluate(`performance.timeOrigin !== ${previousDocument} && document.querySelector('main h1')!==null && document.querySelector('header .primary')?.disabled===false`)) return;
      await delay(60);
    }
    throw new Error('Application did not render');
  };
  const find = 'input[aria-label="Search memories"]';
  const close = 'dialog [aria-label="Close"]';
  const save = 'form .primary';
  const create = 'header .primary';
  const review = 'article h2 button';
  if (extension) {
    const worker = targets.find(t=>t.type==='service_worker' && t.url.endsWith('/open.js'));
    assert(worker,'Extension worker did not start. Set CHROME_PATH to Chromium with unpacked extension support.');
    await send('Target.createTarget',{url:base+'/index.html'});
    await delay(450);
    await send('Page.navigate',{url:worker.url.replace('/open.js','/index.html')});
    for (let i=0;i<80 && !await evaluate("!!document.querySelector('header')");i++) await delay(100);
    assert(await evaluate("!!document.querySelector('header')"),await evaluate("location.href+' '+document.body?.innerText.slice(0,150)")+' '+JSON.stringify(errors));
    await click(create);
    await action("[...document.querySelectorAll('dialog button')].find(button=>button.textContent==='List tabs to choose from').click()");
    for (let i=0;i<40 && !await evaluate("!!document.querySelector('input[name=tab]')");i++) await delay(100);
    await check('extension imports a local tab',"!!document.querySelector('input[name=tab]')");
    await click('input[name=tab]');
    await field('[name=title]','Extension test');
    await click(save);
    for (let i=0;i<80 && !await evaluate("!!document.querySelector('article h2 button')");i++) await delay(100);
    await check('extension saved the workspace',"document.querySelector('article h2')?.textContent==='Extension test'");
    await click(review);
    await click('dialog .primary');
    await delay(450);
    assert((await getTargets()).filter(t=>t.url===base+'/index.html').length>=2);
    console.log('PASS extension reopens selected local tab');
    assert.deepEqual(errors,[]);
    await send('Browser.close').catch(()=>{});
    return;
  }
  await navigate();
  if (process.env.ENGRAM_BROWSER_AI==='1') {
    await require('./browser-ai.cjs')({evaluate,check,click,field,route,action,send,socket,delay});
    assert.deepEqual(errors,[]);
    await send('Browser.close').catch(()=>{});
    return;
  }
  if (process.env.ENGRAM_DEBUG_TEST==='1') {
    await field('[aria-label="Paste an error"]','[12:30:05] GET /auth/callback HTTP 401 Unauthorized. Session cookie missing.');
    await check('Home presents attempts and fix', "document.querySelector('.desk-outcomes')?.innerText.includes('SameSite')");
    await field('[aria-label="Paste an error"]','HTTP 401 Unauthorized');
    await check('ambiguous home query abstains',"document.querySelector('.desk-answer')?.innerText.includes('No reliable match') && !document.querySelector('.desk-outcomes')");
    await action(`window.runFixtures=[{repo:'fixture',repoId:'repo',command:'npm test',id:'fixture-id',status:'candidate',total:2,runs:[
      {time:1000,exitCode:1,error:'TypeError',duration:500,runtime:'v24',commit:'abc',changedPaths:[]},
      {time:2000,exitCode:0,error:'',duration:500,runtime:'v24',commit:'def',changedPaths:['index.js']}
    ]}]`);
    await click('header .mode');
    await check('pass remains a candidate', "document.querySelector('.run-card')?.innerText.includes('Candidate fix')");
    await click('.run-card .text-btn');
    await check('reject saves no fix', "document.querySelector('.run-card').innerText.includes('No fix saved') && !localStorage.getItem('engram.incidents.v1.personal')");
    await click('.run-card .text-btn');
    await click('.run-card input');
    await click('.run-card .secondary');
    await check('explicit confirmation creates case', "document.querySelector('.run-card')?.innerText.includes('View saved case')");
    await click('header .mode');
    await route('/debug');
    const button = text => action(`[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(text)}).click()`);
    await button('Status only');
    await check('ambiguous HTTP status', "document.querySelectorAll('.dm-results .caution').length===2 && !document.querySelector('.dm-results .strong')");
    await button('Missing cookie');
    await check('cookie case ranked first', "document.querySelector('.dm-details h2').textContent.includes('cookie')");
    await button('New case');
    await field('[name=title]','Replay test');
    await field('[name=error]','ExampleError: test fixture');
    await button('Add attempt');
    await field('.dm-step input','Rebuilt project');
    await pick('.dm-step [aria-label="Outcome"]','Resolved');
    await field('.dm-step textarea','Passed 5 tests');
    await button('Save case');
    await check('record confirmed attempt', "document.querySelector('.dm-fix')?.innerText.includes('Passed 5 tests')");
    await navigate();
    await click('header .mode');
    await route('/debug');
    await check('case survives reload', "document.querySelector('.dm-details h2').textContent==='Replay test'");
    await click('header .mode');
    await check('demo kept separate', "document.querySelector('.dm-details h2')?.textContent==='fixture · npm test' && !document.querySelector('.dm-list').innerText.includes('Replay test')");
    await button('Import capsule');
    await action(`{
      const input=document.querySelector('.capsule input[type=file]');
      const data=new DataTransfer();
      const capsule={version:1,title:'Shared test',error:'ExampleError: user fixture',context:'',tags:[],attempts:[],fix:'',verification:''};
      data.items.add(new File([JSON.stringify(capsule)],'case.json',{type:'application/json'}));
      input.files=data.files;
      input.dispatchEvent(new Event('change',{bubbles:true}));
    }`);
    await check('preview imported capsule', "document.querySelector('dialog').innerText.includes('Shared test')");
    await click('dialog .primary');
    await check('confirmed import saved', "document.querySelector('.dm-details h2')?.textContent==='Shared test'");
    if(await evaluate("!!sessionStorage.getItem('test-cases')")) {
      await click('[aria-label="Edit case"]');
      await field('dialog [name=title]','Stale edit');
      await action(`{
        const state=JSON.parse(sessionStorage.getItem('test-cases'));
        state.rows[0].title='Saved by desktop';
        state.revision=crypto.randomUUID();
        sessionStorage.setItem('test-cases',JSON.stringify(state));
        window.dispatchEvent(new Event('focus'));
      }`);
      await button('Save case');
      await check('stale edit blocked', "document.querySelector('dialog [role=alert]')?.textContent.includes('changed elsewhere')");
      await click(close);
      await check('desktop edit visible', "document.querySelector('.dm-details h2')?.textContent==='Saved by desktop'");
      await action(`{
        const row=JSON.parse(sessionStorage.getItem('test-cases')).rows[0];
        localStorage.setItem('engram.incidents.v1.personal',JSON.stringify([{...row,id:'legacy',title:'Legacy case'}]));
        window.dispatchEvent(new Event('focus'));
      }`);
      await check('verified migration', "document.querySelector('.dm-list').textContent.includes('Legacy case') && !localStorage.getItem('engram.incidents.v1.personal')");
    }
    await click('header .mode');
    for (const width of [375,768,1440]) {
      await send('Emulation.setDeviceMetricsOverride',{width,height:800,deviceScaleFactor:1,mobile:false});
      await check('case fits '+width,'document.documentElement.scrollWidth<=innerWidth');
      await button('View graph');
      await check('graph fits '+width,'!!document.querySelector(".iv-node") && document.documentElement.scrollWidth<=innerWidth');
      await click('.iv-node');
      await check('focus a single branch '+width,"document.querySelectorAll('.iv-map').length===1 && !!document.querySelector('.iv-focused')");
      await button('Open case');
    }
    await route('/focus?id=demo&frame=demo%3A1');
    await click('.evidence a');
    await check('replay OCR matches case', "!!document.querySelector('.dm-results .strong')");
    assert.deepEqual(errors,[]);
    await send('Browser.close').catch(()=>{});
    return;
  }
  if (process.env.ENGRAM_FOCUS==='1') {
    const run = require('./focus.cjs');
    await run({evaluate,check,click,field,route,action,send,connected,staticBuild,delay});
    if (staticBuild) {
      assert(requested.some(url=>url.endsWith('/demo/1.jpg')),'Static replay loaded the HTTP 401 screenshot');
      for (const i of [0,1,2,3,4]) assert(requested.some(url=>url.endsWith('/demo/workspace-'+i+'.jpg')));
      assert.deepEqual(requested.filter(url=>/^https?:/.test(url) &&
        (new URL(url).origin!==new URL(base).origin || new URL(url).pathname.includes('/engine/'))),[]);
      console.log('PASS standalone replay and search made no engine or external HTTP requests');
    }
    assert.deepEqual(errors,[]);
    await send('Browser.close').catch(()=>{});
    return;
  }
  if (connected) {
    const wait = async (condition, attempts=150) => {
      for (let i=0;i<attempts;i++) {
        if (await evaluate(condition)) return;
        await delay(150);
      }
      throw Error('Timed out waiting for '+condition);
    };
    await wait("document.querySelector('.engine-status')?.textContent.includes('Semantic ready')",600);
    await check('loopback engine ready', "location.pathname==='/index.html' && document.querySelector('.engine-status').textContent.includes('OCR available')");
    if (await evaluate("document.querySelector('.mode').textContent==='Personal'")) await click('.mode');
    await route('/search');
    await field(find,'Where was I having trouble signing in?');
    await wait("document.querySelector('article h2')?.textContent==='Authentication failure'");
    await check('demo semantic result with evidence',"document.querySelector('article small').textContent.includes('Semantic match')");
    await click(review);
    await check('demo screenshot and detected HTTP error',"document.querySelector('dialog img') && document.querySelector('dialog').textContent.includes('HTTP 401')");
    await click(close);
    await evaluate(`{
      window.normalEngineFetch=window.fetch;
      window.fetch=(url,...args)=>String(url)==='/engine/search'
        ? new Promise((resolve,reject)=>{window.failEngineSearch=()=>reject(Error('Search unavailable'));})
        : normalEngineFetch(url,...args);
    }`);
    await field(find,'Connection refused');
    await wait("typeof window.failEngineSearch==='function'");
    await check('search reports loading while the engine is pending',"document.querySelector('main [role=status]').textContent.includes('Searching local index')");
    await action('failEngineSearch(); window.fetch=normalEngineFetch;');
    await wait("document.querySelector('main [role=status]').textContent.includes('Local search unavailable')");
    await check('search failure preserves keyword results',"document.querySelector('article h2')?.textContent==='Database connection'");
    await click(create);
    await action(`(async()=>{
      const canvas=document.createElement('canvas');
      canvas.width=960;canvas.height=240;
      const ctx=canvas.getContext('2d');
      ctx.fillStyle='white';ctx.fillRect(0,0,960,240);
      ctx.fillStyle='black';ctx.font='40px Arial';
      ctx.fillText('Python traceback (most recent call last):',30,70);
      ctx.fillText('ModuleNotFoundError: No module named pandas',30,155);
      const file=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
      const files=new DataTransfer();
      files.items.add(new File([file],'test.png',{type:'image/png'}));
      const input=document.querySelector('input[type=file]');
      input.files=files.files;
      input.dispatchEvent(new Event('change',{bubbles:true}));
    })()`);
    await wait("!!document.querySelector('dialog textarea')?.value.includes('pandas')");
    await check('real OCR and suggested title',"document.querySelector('[name=title]').value.includes('Python') && document.querySelector('dialog img').naturalWidth===960");
    const testName = 'Synthetic upload '+Date.now();
    await field('[name=title]',testName);
    await field('[name=urls]',base+'/index.html?test=local');
    await click(save);
    await wait("!document.querySelector('dialog')");
    await check('engine save without localStorage duplication',"!localStorage.engram && document.querySelector('.mode').textContent==='Personal'");
    await route('/search');
    await field(find,'Where was Python unable to find a package?');
    await wait("document.querySelector('article h2')?.textContent==="+JSON.stringify(testName));
    await check('semantic search using OCR text',"document.querySelector('article small').textContent.includes('Screenshot text')");
    await click(review);
    await check('evidence and recoverable tab',"document.querySelector('dialog').textContent.includes('ModuleNotFoundError') && document.querySelector('dialog a').href.includes('test=local')");
    await click('dialog .primary');
    await delay(450);
    assert((await getTargets()).some(t=>t.url===base+'/index.html?test=local'));
    console.log('PASS local workspace resumed');
    await click('dialog .danger');
    await wait("!document.querySelector('dialog')");
    await check('deleted synthetic upload',"!document.querySelector('article')");
    const legacy = 'Legacy migration '+Date.now();
    await evaluate(`localStorage.engram=JSON.stringify([{title:${JSON.stringify(legacy)},note:"Browser note",time:1,urls:["https://example.org"]}])`);
    await navigate();
    await route('/privacy');
    await wait("document.querySelector('main .primary')?.textContent.includes('Move browser sessions')");
    await click('main .primary');
    await wait("document.querySelector('.local').textContent.includes('Local engine connected')");
    await check('explicit browser migration preserves record and retires browser copy',
      `localStorage.engram==='[]' && document.querySelector('main').textContent.includes(${JSON.stringify(legacy)})`);
    await click('.box:last-child button.danger');
    await wait(`!document.querySelector('main').textContent.includes(${JSON.stringify(legacy)})`);
    assert.deepEqual(errors,[]);
    await send('Browser.close').catch(()=>{});
    return;
  }
  await check('browser fallback when engine unavailable',"document.querySelector('.local').textContent.includes('Browser-only mode')");
  await evaluate('document.fonts.ready');
  await check('demo mode, local Inter and logo', "document.querySelector('.mode').textContent==='Demo mode' && document.fonts.check('14px Inter Variable') && document.querySelector('.brand img').naturalWidth>0");
  for (const [width,height] of [[1366,768],[1920,1080],[768,1024],[390,844],[360,740]]) {
    await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<600});
    await delay(250);
    await check('dashboard fits '+width+'x'+height,"document.documentElement.scrollWidth<=innerWidth && document.querySelector('.hero').scrollWidth<=document.querySelector('.hero').clientWidth");
    if (process.env.ENGRAM_SHOTS) {
      const shot = await send('Page.captureScreenshot',{format:'png'});
      fs.writeFileSync(path.join(process.env.ENGRAM_SHOTS,width+'.png'),Buffer.from(shot.data,'base64'));
    }
    if (width===390) {
      await click('[aria-label="Open menu"]');
      await check('mobile navigation opens',"document.querySelector('aside').offsetWidth>0");
      await click('aside a[href="#/timeline"]');
      await check('mobile timeline navigation',"document.querySelector('.hour') && !document.querySelector('aside').offsetWidth && document.documentElement.scrollWidth<=innerWidth");
      await route('/');
    }
  }
  await send('Emulation.clearDeviceMetricsOverride');
  await route('/search');
  await check('sample library renders 17 workspaces',"document.querySelectorAll('article').length===17");
  await field(find,'cookie login');
  await check('keyword search matches all terms and highlights safely',"document.querySelectorAll('article').length===2 && document.querySelectorAll('mark').length>=2");
  await action("[...document.querySelectorAll('article h2 button')].find(b=>b.textContent==='Debug the login error').click()");
  await check('login scenario includes evidence and next action',"document.querySelectorAll('dialog a').length===3 && document.querySelector('dialog').textContent.includes('SameSite')");
  await click(close);
  await field(find,'no-such-memory');
  await check('search empty state',"document.querySelector('.empty').textContent.includes('No matching sessions')");
  await click('.filters .text-btn');
  for(let i=0;i<50 && !await evaluate("!!document.querySelector('article h2')");i++) await delay(60);
  await pick('[aria-label="Sort"]','Oldest first');
  await check('oldest-first ordering',"document.querySelector('article h2').textContent==='Design the project gallery'");
  await click(review);
  await check('review opens dialog with source links',"document.querySelector('dialog').open && document.querySelectorAll('dialog a').length===1");
  await click(close);
  await pick('[aria-label="Domain"]','react.dev');
  await click('[aria-label="List view"]');
  await check('domain filter and list view',"document.querySelectorAll('.list article').length===3");
  await route('/timeline');
  await click('[aria-label="Previous day"]');
  await check('previous day groups sessions by hour',"document.querySelectorAll('.hour').length===3 && document.querySelectorAll('article').length===3");
  await route('/graph');
  await action("document.querySelector('.graph svg').scrollIntoView({block:'center'})");
  const graphPoints = () => evaluate(`[...document.querySelectorAll('.graph [data-node]')].map(n=>{
    const m=n.getScreenCTM();return {x:m.e,y:m.f}
  })`);
  const beforeDrag=await graphPoints();
  const {x:gx,y:gy}=beforeDrag[0];
  const dx=gx>await evaluate('innerWidth/2')?-100:100;
  const mouse=(type,x,buttons)=>send('Input.dispatchMouseEvent',{type,x,y:gy,button:'left',buttons,clickCount:1});
  await mouse('mousePressed',gx,1);
  for(let i=1;i<=6;i++) await mouse('mouseMoved',gx+dx*i/6,1);
  await mouse('mouseReleased',gx+dx,0);
  await delay(350);
  const afterDrag=await graphPoints();
  assert(Math.abs(afterDrag[0].x-gx-dx)<3,'dragged node followed pointer');
  assert(afterDrag.slice(1).some((point,i)=>Math.abs(point.x-beforeDrag[i+1].x)>3),'other nodes responded');
  await check('drag does not trigger click zoom',"document.querySelector('.graph-scale').textContent==='100%'");
  await check('visible graph labels do not overlap',`(()=>{
    const boxes=Array.from(document.querySelectorAll('.workspace-network text'),t=>t.getBoundingClientRect());
    return boxes.length>1 && boxes.every((a,i)=>boxes.slice(i+1).every(b=>a.right<=b.left||b.right<=a.left||a.bottom<=b.top||b.bottom<=a.top));
  })()`);
  await click('[aria-label="Reset view"]');
  await action("document.querySelector('.graph [role=button]').dispatchEvent(new MouseEvent('click',{bubbles:true}))");
  await check('graph selection centers and zooms',`(()=>{
    const node=document.querySelector('.graph [aria-pressed=true]');
    const m=node.transform.baseVal.getItem(0).matrix;
    const camera=document.querySelector('.graph svg g').transform.baseVal;
    return camera.getItem(1).matrix.a===2 && Math.abs(camera.getItem(0).matrix.e+2*m.e)<.01;
  })()`);
  await click('[aria-label="Zoom in"]');
  await check('graph manual zoom',"document.querySelector('.graph svg g').getAttribute('transform').includes('scale(2.4)')");
  await click('[aria-label="Reset view"]');
  await check('graph reset',"!document.querySelector('.graph [aria-pressed=true]')");
  await click(create);
  await evaluate(`navigator.mediaDevices.getDisplayMedia = async () => {
    const canvas = document.createElement('canvas');
    canvas.width=128;
    canvas.height=64;
    const context=canvas.getContext('2d');
    window.syntheticStream=canvas.captureStream(12);
    setTimeout(()=>context.fillRect(0,0,64,64),30);
    return syntheticStream;
  }`);
  await click('dialog .secondary');
  for (let i=0;i<60 && !await evaluate("!!document.querySelector('dialog img')");i++) await delay(75);
  await check('single synthetic frame captured and stream stopped',"document.querySelector('dialog img')?.src.startsWith('data:image/jpeg;base64,') && syntheticStream.getTracks().every(t=>t.readyState==='ended')");
  await click('dialog .secondary');
  await check('snapshot removal',"!document.querySelector('dialog img')");
  await evaluate("navigator.mediaDevices.getDisplayMedia=async()=>{throw new DOMException('Cancelled','NotAllowedError')}");
  await click('dialog .secondary');
  await check('capture cancellation leaves form usable',"document.querySelector('dialog [role=alert]').textContent.includes('cancelled') && !document.querySelector('form .primary').disabled");
  await click(save);
  await check('required fields rejected','document.querySelector("dialog [role=alert]") && document.querySelector("dialog").open');
  await field('[name=title]','Smoke session');
  for (const url of ['javascript:alert(1)', 'https://user:password@example.org']) {
    await field('[name=urls]',url);
    await click(save);
    await check('unsafe scheme or embedded credentials rejected','document.querySelector("dialog [role=alert]") && !localStorage.getItem("engram")');
  }
  await field('[name=title]','<img src=x onerror=alert(1)>');
  await field('[name=note]','Resume synthetic test');
  await field('[name=urls]',`${base}/index.html?smoke=selected\n${base}/index.html?smoke=unchecked\n${base}/index.html?smoke=selected`);
  await click(save);
  await check('save, deduplication and HTML escaping',"JSON.parse(localStorage.engram)[0].urls.length===2 && document.querySelectorAll('article').length===1 && document.querySelector('article h2').textContent==='<img src=x onerror=alert(1)>' && !document.querySelector('article h2 img')");
  await navigate();
  await check('saved session survives reload',"document.querySelector('.mode').textContent==='Personal' && document.querySelector('.hero h3').textContent.includes('onerror')");
  await click('.hero .primary');
  await evaluate('window.realOpen=window.open;window.open=()=>null');
  await click('dialog .primary');
  await check('blocked popups leave individual links available',"document.querySelector('dialog [role=status]').textContent.includes('blocked') && document.querySelectorAll('dialog a').length===2");
  await evaluate('window.open=window.realOpen');
  await click('dialog .resource:nth-of-type(2) input');
  await click('dialog .primary');
  await delay(400);
  const opened = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  assert(opened.some(t => t.url === `${base}/index.html?smoke=selected`));
  assert(!opened.some(t => t.url === `${base}/index.html?smoke=unchecked`));
  console.log('PASS reopen only selected tab (local test URL)');
  await click('dialog .secondary');
  await field('[name=next]','Inspect callback');
  await click(save);
  await check('edit persists next step',"JSON.parse(localStorage.engram)[0].next==='Inspect callback'");
  await click('article [aria-label="Delete workspace"]');
  await check('delete session updates storage and empty state',"JSON.parse(localStorage.engram).length===0 && document.querySelector('.empty').textContent.includes('No workspaces yet')");
  for (const raw of ['{broken', '{}', '[{"title":"broken"}]', '[{"title":"bad","note":"","urls":["javascript:alert(1)"],"time":1}]']) {
    await evaluate(`localStorage.engram=${JSON.stringify(raw)}`);
    await navigate();
    await check('invalid storage recovers without modifying original: ' + raw, `document.querySelector('.warning') && localStorage.engram===${JSON.stringify(raw)} && document.querySelector('.mode').textContent==='Demo mode'`);
  }
  await evaluate("localStorage.clear()");
  await navigate();
  await click(create);
  await field('[name=title]','Quota test');
  await field('[name=urls]','https://example.org');
  await evaluate("let chunk=1024*1024,n=0;while(chunk>=1){try{localStorage['fill'+n]='x'.repeat(chunk);n++}catch{chunk=Math.floor(chunk/2)}}");
  await click(save);
  await check('storage failure leaves save dialog open', 'testAlerts.some(m=>m.includes("Storage full")) && document.querySelector("dialog").open');
  await evaluate('localStorage.clear()');
  await click(close);
  await route('/privacy');
  const importFile = async raw => action(`{
    const files = new DataTransfer();
    files.items.add(new File([${JSON.stringify(raw)}],'test.json'));
    const input = document.querySelector('#import');
    input.files=files.files;
    input.dispatchEvent(new Event('change',{bubbles:true}));
  }`);
  await importFile('[{"title":"Unsafe","note":"","urls":["javascript:alert(1)"],"time":1}]');
  await check('invalid import rejected',"document.querySelector('main [role=alert]') && !localStorage.engram");
  await importFile(JSON.stringify([{title:'Legacy',note:'Old note',urls:['https://example.org'],time:1}]));
  await check('legacy import retains original fields',"JSON.parse(localStorage.engram)[0].note==='Old note'");
  await route('/settings');
  await field('[name=name]','Demo');
  await click('[name=reduced]');
  await click(save);
  await route('/');
  await check('settings apply to greeting and motion',"document.querySelector('h1').textContent.includes('Demo') && !!document.querySelector('.reduced')");
  await route('/privacy');
  await click('.box .danger');
  await check('clear removes personal data and preferences',"!localStorage.engram && !localStorage.getItem('engram.preferences')");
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
