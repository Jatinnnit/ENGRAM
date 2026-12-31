const assert = require('node:assert/strict');

module.exports = async ({evaluate,check,click,field,route,action,send,socket,delay})=>{
  const wait = async (condition,seconds=60)=>{
    const deadline=Date.now()+seconds*1000;
    while (Date.now()<deadline) {
      if (await evaluate(condition)) return;
      await delay(120);
    }
    const status=await evaluate("document.querySelector('main')?.innerText.slice(-900)");
    throw Error('Timed out: '+condition+' '+status);
  };
  const aiPanel='[aria-label="On-device AI"]';
  const status='document.querySelector(\'[aria-label="On-device AI"] [role=status]\')?.textContent';
  const isReady=status+"?.includes('Semantic search · Ready')";
  const search='input[aria-label="Search memories"]';
  const requests=[];
  const sessions=new Set();
  let blocked=true;
  const blockedPatterns=['*://huggingface.co/*','*://*.huggingface.co/*','*://*.hf.co/*'];
  const failures=[];
  socket.addEventListener('message',event=>{
    const info=JSON.parse(event.data);
    if (info.method==='Network.requestWillBeSent') requests.push(info.params.request);
    if (info.method==='Target.detachedFromTarget') sessions.delete(info.params.sessionId);
    if (info.method==='Target.attachedToTarget') {
      const id=info.params.sessionId;
      sessions.add(id);
      void (async()=>{
        await send('Network.enable',{},id);
        await send('Network.setBlockedURLs',{urls:blocked?blockedPatterns:[]},id);
        await send('Target.setAutoAttach',{autoAttach:true,waitForDebuggerOnStart:true,flatten:true},id);
        await send('Runtime.runIfWaitingForDebugger',{},id);
      })().catch(error=>{if (sessions.has(id)) failures.push(String(error));});
    }
  });
  await send('Network.enable');
  await send('Target.setAutoAttach',{autoAttach:true,waitForDebuggerOnStart:true,flatten:true});
  await send('Network.setBlockedURLs',{urls:blockedPatterns});
  await check('standalone starts with keyword mode and no model',status+"?.includes('Keyword fallback')");
  await click(aiPanel+' button:first-child');
  await wait(status+"?.includes('Failed')",75);
  await route('/search');
  await field(search,'connection refused');
  await wait("document.querySelector('article')?.textContent.includes('Database connection')");
  console.log('PASS model download failure leaves keyword search available');
  blocked=false;
  await send('Network.setBlockedURLs',{urls:[]});
  for (const id of sessions) await send('Network.setBlockedURLs',{urls:[]},id);
  await route('/');
  await click(aiPanel+' button:first-child');
  await wait(isReady,175);
  const cold=await evaluate("performance.getEntriesByName('engram-model-load').at(-1).duration");
  console.log('PASS real MiniLM initialization');
  await click(aiPanel+' button:nth-child(2)');
  const names=['Authentication failure','Python dependency','Database connection','React rendering','Classification evaluation'];
  const signals=['401','pandas','5432','TypeError','Confusion matrix'];
  const ocr=[];
  const embed=[];
  for (const [i,title] of names.entries()) {
    if (i) await click('header [aria-label="Save workspace"]');
    const start=Date.now();
    await action(`(async()=>{
      const response=await fetch('./demo/workspace-${i}.jpg');
      const blob=await response.blob();
      const transfer=new DataTransfer();
      transfer.items.add(new File([blob],'fixture.jpg',{type:'image/jpeg'}));
      const input=document.querySelector('dialog input[type=file]');
      input.files=transfer.files;
      input.dispatchEvent(new Event('change',{bubbles:true}));
    })()`);
    await wait("document.querySelector('dialog textarea[maxlength=\"50000\"]')?.value.toLowerCase().includes("+JSON.stringify(signals[i].toLowerCase())+")",100);
    ocr.push(Date.now()-start);
    await check('OCR suggested a title '+i,"document.querySelector('dialog [name=title]').value.length>0");
    await field('dialog [name=title]',title);
    await click('dialog form .primary');
    await wait("!document.querySelector('dialog') && document.querySelector('main h1')?.textContent==='Workspaces'");
    await wait(`(async()=>{
      const db=await new Promise((resolve,reject)=>{const request=indexedDB.open('engram-personal');request.onsuccess=()=>resolve(request.result);request.onerror=reject});
      const rows=await new Promise(resolve=>{const request=db.transaction('workspaces').objectStore('workspaces').getAll();request.onsuccess=()=>resolve(request.result)});
      db.close();
      const saved=rows.find(row=>row.row.title===${JSON.stringify(title)});
      return !!(saved?.screenshot instanceof Blob && saved?.thumbnail instanceof Blob &&
        saved.row.urls.length===0 && saved.index?.vectors[0]?.length===384 &&
        Math.abs(Math.hypot(...saved.index.vectors[0])-1)<.001);
    })()`);
    embed.push(await evaluate("performance.getEntriesByName('engram-embedding').at(-1).duration"));
  }
  console.log('PASS five screenshot-only records saved with normalized vectors');
  const queries=['Where was I having trouble signing in?','Find the database connectivity problem.',
    'Where was Python unable to find a package?','Show me the classification evaluation.',
    'What broke in my React component?','HTTP 401','ModuleNotFoundError'];
  const expect=[0,2,1,4,3,0,1];
  const rankings=[];
  async function retrieve(query) {
    const start=Date.now();
    await field(search,query);
    await wait("document.querySelector('main [role=status]')?.textContent.includes('Semantic + keyword search')");
    return {ms:Date.now()-start,titles:await evaluate("[...document.querySelectorAll('article h2')].map(el=>el.textContent)")};
  }
  await route('/search');
  for (const [i,query] of queries.entries()) {
    const result=await retrieve(query);
    rankings.push({query,expected:names[expect[i]],...result});
  }
  for (const query of ['How should I knead sourdough at home?','Where is the airport train station?']) {
    rankings.push({query,expected:null,...await retrieve(query)});
  }
  assert(rankings.slice(0,7).filter(item=>item.titles.slice(0,3).includes(item.expected)).length>=6);
  assert(rankings.slice(-2).some(item=>item.titles.length===0));
  await retrieve(queries[0]);
  await click('article h2 button');
  await wait("document.querySelector('dialog img')?.naturalWidth>0");
  await click('dialog [aria-label="Close"]');
  await route('/ask');
  await field('input[aria-label="Ask ENGRAM"]',queries[0]);
  await click('main form .primary');
  await wait("document.querySelector('main section')?.textContent.includes('Authentication failure')");
  await click('main section button');
  await wait("document.querySelector('dialog img')?.naturalWidth>0");
  await click('dialog [aria-label="Close"]');
  console.log('PASS real semantic evidence in Search and Ask');
  const cached=JSON.parse(await evaluate(`(async()=>{
    const cache=await caches.open('engram-minilm-v1');
    const keys=await cache.keys();
    let bytes=0;
    for (const key of keys) bytes+=(await (await cache.match(key)).blob()).size;
    const {usage,quota}=await navigator.storage.estimate();
    return JSON.stringify({bytes,entries:keys.map(key=>new URL(key.url).pathname.split('/').at(-1)),storage:{usage,quota}});
  })()`));
  console.log('BROWSER_AI_COLD '+JSON.stringify({cold,ocr,embed,cached,rankings}));
  blocked=true;
  await send('Network.setBlockedURLs',{urls:blockedPatterns});
  for (const id of sessions) await send('Network.setBlockedURLs',{urls:blockedPatterns},id);
  await route('/');
  const documentTime=await evaluate('performance.timeOrigin');
  await send('Page.reload');
  await wait(`performance.timeOrigin!==${documentTime} && !!document.querySelector(${JSON.stringify(aiPanel)})`);
  await wait("document.querySelector('.mode')?.textContent==='Personal'");
  await click(aiPanel+' button:first-child');
  await wait(isReady,90);
  const warm=await evaluate("performance.getEntriesByName('engram-model-load').at(-1).duration");
  await route('/search');
  assert((await retrieve(queries[0])).titles.includes(names[0]));
  console.log('PASS cached model and persisted results after reload with external downloads blocked');
  await click('header [aria-label="Save workspace"]');
  await action(`(async()=>{
    const bitmap=await createImageBitmap(await (await fetch('./demo/workspace-0.jpg')).blob());
    const canvas=document.createElement('canvas');
    canvas.width=bitmap.width; canvas.height=bitmap.height;
    canvas.getContext('2d').drawImage(bitmap,0,0);
    bitmap.close();
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
    const transfer=new DataTransfer();
    transfer.items.add(new File([blob],'fixture.png',{type:'image/png'}));
    const form=document.querySelector('dialog form');
    form.dispatchEvent(new ClipboardEvent('paste',{clipboardData:transfer,bubbles:true,cancelable:true}));
  })()`);
  await wait("document.querySelector('dialog textarea[maxlength=\"50000\"]')?.value.includes('401')");
  await click('dialog [aria-label="Close"]');
  console.log('PASS cached OCR reads a pasted PNG with external downloads blocked');
  await route('/search');
  await retrieve(queries[0]);
  await click('article h2 button');
  await click('dialog .secondary');
  const resource=process.env.ENGRAM_URL+'/index.html?phase6=resume';
  await field('dialog [name=urls]',resource);
  await click('dialog form .primary');
  await wait("!document.querySelector('dialog')");
  await click('article h2 button');
  await click('dialog .primary');
  const deadline=Date.now()+5000;
  let opened=false;
  while(Date.now()<deadline && !opened) {
    opened=(await send('Target.getTargets')).targetInfos.some(target=>target.url===resource);
    if (!opened) await delay(120);
  }
  assert(opened,'The approved browser workspace resource reopened');
  await click('dialog [aria-label="Close"]');
  await click('header .mode');
  await wait("document.querySelector('.mode')?.textContent==='Demo mode'");
  await field(search,'database connection');
  await wait("document.querySelector('article')?.textContent.includes('Database connection')");
  await check('demo scope uses its synthetic record',"document.querySelectorAll('article').length>=1 && !document.querySelector('article [aria-label^=Delete]')");
  await click('header .mode');
  await route('/privacy');
  await action(`{
    localStorage.setItem('engram',JSON.stringify([{title:'Older workspace',note:'Legacy storage',time:1,urls:['https://example.com/']}]));
    window.dispatchEvent(new StorageEvent('storage',{key:'engram'}));
  }`);
  await action("[...document.querySelectorAll('button')].find(button=>button.textContent==='Move older browser records to IndexedDB').click()");
  await wait("!localStorage.getItem('engram') && !document.querySelector('main').textContent.includes('Move older browser records')");
  await check('migration keeps the verified record',"document.querySelector('main').textContent.includes('Older workspace')");
  const legacyFile=`{
    const transfer=new DataTransfer();
    transfer.items.add(new File([JSON.stringify([{title:'Older workspace',note:'Legacy storage',time:1,urls:['https://example.com/']}])],'legacy.json',{type:'application/json'}));
    const input=document.getElementById('import');
    input.files=transfer.files;
    input.dispatchEvent(new Event('change',{bubbles:true}));
  }`;
  await action(legacyFile);
  await wait("!document.querySelector('header .primary').disabled");
  await check('duplicate import leaves one workspace',"document.querySelector('main').textContent.split('Older workspace').length===2");
  await action("[...document.querySelectorAll('main section:last-child button')].find(button=>button.parentNode.textContent.includes('Older workspace')).click()");
  await wait("!document.querySelector('main').textContent.includes('Older workspace')");
  await action("[...document.querySelectorAll('button')].find(button=>button.textContent==='Remove downloaded AI assets').click()");
  await wait("document.querySelector('main').textContent.includes('Downloaded model and language data cleared')");
  await check('model cache removed separately',"caches.has('engram-minilm-v1').then(exists=>!exists)");
  await click('main section:first-of-type .danger');
  await wait("document.querySelector('main').textContent.includes('Your personal library is empty')");
  await check('no new screenshot data in localStorage',"!localStorage.getItem('engram')");
  const outside=requests.filter(request=>/^https?:/.test(request.url) && !request.url.startsWith(process.env.ENGRAM_URL));
  assert(outside.every(request=>request.method==='GET' && !request.postData));
  assert(!requests.some(request=>request.url.includes('/engine/')));
  assert.deepEqual(failures,[]);
  console.log('BROWSER_AI_BENCHMARK '+JSON.stringify({cold,warm,ocr,embed,cached,rankings}));
};
