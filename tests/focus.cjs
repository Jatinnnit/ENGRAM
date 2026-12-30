// Uses only a synthetic canvas stream and a disposable engine database.
module.exports = async ({evaluate,check,click,field,route,action,send,connected,staticBuild,delay})=>{
  const wait = async (condition, attempts=160)=>{
    for(let i=0;i<attempts;i++){
      if(await evaluate(condition)) return;
      await delay(150);
    }
    throw Error('Timed out: '+condition+' '+await evaluate("document.querySelector('main').innerText.slice(0,350)"));
  };
  const button = label=>action(`[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(label)}).click()`);
  const ask = async query=>{
    await field('input[aria-label="Ask ENGRAM"]',query);
    await button('Find evidence');
    await wait("!!document.querySelector('main h2') && !document.querySelector('form button').disabled");
  };
  if(connected) await wait("document.querySelector('.engine-status')?.textContent.includes('Semantic ready')",600);
  if (staticBuild) {
    await check('standalone onboarding offers five actions',
      "document.querySelectorAll('[aria-labelledby=demo-guide] button:not(.icon),[aria-labelledby=demo-guide] a').length===5");
    await button('Inspect screenshot evidence');
    await wait("document.querySelector('dialog img')?.naturalWidth>0");
    await check('standalone evidence discloses precomputed OCR',"document.querySelector('dialog').textContent.includes('Precomputed OCR')");
    await click('dialog [aria-label=Close]');
    await button('Review and resume a workspace');
    await check('onboarding can resume approved resources',"document.querySelector('dialog .primary').textContent.includes('Resume workspace')");
    await click('dialog [aria-label=Close]');
    await button('Find a forgotten memory');
    await check('onboarding pre-fills a searchable example',"document.querySelector('input[aria-label=\"Search memories\"]').value==='database connection'");
    await click('aside a[href="#/"]');
    await click('[aria-labelledby=demo-guide] a[href="#/focus?id=demo"]');
    await wait("document.querySelector('.viewer img')?.naturalWidth>0");
    await send('Page.reload');
    await wait("document.querySelector('.viewer img')?.naturalWidth>0");
    await check('standalone replay hash survives a full reload',"document.querySelector('main h1').textContent==='Authentication and cookies'");
    await click('aside a[href="#/"]');
    await click('[aria-labelledby=demo-guide] a[href="#/ask"]');
    await check('onboarding opens Ask ENGRAM',"document.querySelector('main h1').textContent==='Ask ENGRAM'");
    await route('/search');
    for (const [query,title] of [['HTTP 401','Authentication failure'],['No module named pandas','Python dependency'],
      ['Connection refused','Database connection'],['TypeError','React rendering'],['confusion matrix','Classification evaluation']]) {
      await field('input[aria-label="Search memories"]',query);
      await action(`[...document.querySelectorAll('article h2 button')].find(b=>b.textContent===${JSON.stringify(title)}).click()`);
      await wait("document.querySelector('dialog img')?.naturalWidth>0");
      await check('standalone synthetic fixture '+title,"document.querySelector('dialog').textContent.includes('Precomputed OCR')");
      await click('dialog [aria-label=Close]');
    }
    for (const [path,title] of [['/workspaces','Workspaces'],['/timeline','Timeline'],['/graph','Memory Graph'],
      ['/focus','Focus Sessions'],['/ask','Ask ENGRAM'],['/privacy','Privacy'],['/settings','Settings']]) {
      await click(`aside a[href="#${path}"]`);
      await check('navigation '+title,`document.querySelector('main h1').textContent===${JSON.stringify(title)}`);
    }
    await click('aside a[href="#/"]');
    await click('[aria-label="Dismiss demo guide"]');
    await send('Page.reload');
    await wait("document.querySelector('main h1')?.textContent.startsWith('Good')");
    await check('onboarding dismissal persists', "!document.getElementById('demo-guide') && localStorage.getItem('engram.guideDismissed')==='1'");
    await click('header .mode');
    await check('standalone personal library excludes demo workspaces',"document.querySelector('.empty')?.textContent.includes('Your personal library is empty')");
    await click('header .mode');
  }
  await route('/focus');
  await check('capture availability matches engine',`document.querySelector('main .primary').disabled===${!connected}`);
  await button('Replay session');
  await wait("document.querySelector('.viewer img')?.naturalWidth>0");
  await check('read-only synthetic replay',"document.querySelectorAll('.filmstrip button').length===5 && !document.querySelector('.replay form')");
  await click('[aria-label="Next capture"]');
  await check('HTTP error jump',"document.querySelector('.evidence').textContent.includes('401')");
  await click('[aria-label="Previous capture"]');
  await action("document.querySelector('.replay').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}))");
  await check('keyboard navigation',"document.querySelector('.evidence').textContent.includes('401')");
  await field('input[type=range]','3');
  await check('seek timeline',"document.querySelector('.evidence').textContent.includes('SameSite')");
  await field('input[aria-label="Search within session"]','configuration');
  await click('.replay .filters button');
  await check('search jumps to evidence',"document.querySelector('.evidence').textContent.includes('Cookie configuration')");
  for (const width of [1366,390]) {
    await send('Emulation.setDeviceMetricsOverride',{width,height:840,deviceScaleFactor:1,mobile:width<500});
    await delay(240);
    await check('replay fits '+width,'document.documentElement.scrollWidth<=innerWidth');
    if(process.env.ENGRAM_SHOTS) {
      const image=await send('Page.captureScreenshot',{format:'png'});
      require('node:fs').writeFileSync(process.env.ENGRAM_SHOTS+'/replay-'+width+'.png',Buffer.from(image.data,'base64'));
    }
  }
  await send('Emulation.clearDeviceMetricsOverride');
  await route('/ask');
  await ask('What errors did I encounter today?');
  await check('today and error evidence',"document.querySelector('main').textContent.includes('401')");
  await click('main a[href*="frame=demo"]');
  await check('evidence link opens matching screenshot',"document.querySelector('.evidence').textContent.includes('401')");
  await route('/ask');
  await ask('What happened before HTTP 401 in my last session?');
  await check('previous capture',"document.querySelector('main section').textContent.includes('Sign-in flow')");
  await ask('What happened after HTTP 401 in my last session?');
  await check('next capture',"document.querySelector('main section').textContent.includes('Cookie configuration')");
  await ask('What errors did I encounter yesterday?');
  await check('yesterday filter',"document.querySelector('main h2').textContent.includes('Insufficient') || [...document.querySelectorAll('main section small')].every(el=>!el.textContent.startsWith('Today'))");
  await ask('What errors did I encounter yesterday while baking bread?');
  await check('no unsupported evidence',"document.querySelector('main h2').textContent.includes('Insufficient')");
  await ask('Which task should I resume?');
  await check('saved action evidence',"document.querySelector('main').textContent.includes('Saved next action')");
  await ask('What errors did I encounter in the last hour?');
  await check('last hour filter',"document.querySelector('main').textContent.includes('401')");
  await ask('Related memories for HTTP 401');
  await check('related memories have evidence links',"document.querySelectorAll('main section').length>1");
  if (process.env.ENGRAM_AUDIT==='1') {
    console.log('RETRIEVAL MODE',await evaluate("document.querySelector('main h1 + p').textContent"));
    for (const query of [
      'What errors did I encounter today?',
      'What happened before the database error?',
      'Where was I having trouble signing in?',
      'Which task should I resume?',
      'How do I calibrate a lunar seismometer?'
    ]) {
      await ask(query);
      if (query.includes('signing in')) {
        await check('sign-in query has reviewable login evidence',"document.querySelector('main section')?.textContent.includes('401')");
      }
      if (query.includes('seismometer')) {
        await check('insufficient evidence on unsupported query',"document.querySelectorAll('main section').length===0 && document.querySelector('main h2').textContent.includes('Insufficient')");
      }
      if (query.includes('database')) {
        await check('database query opens the preceding memory and reference',
          "document.querySelectorAll('main section').length===2 && document.querySelectorAll('main section h2')[1].textContent==='Database connection'");
      }
      const results=await evaluate(`({
        label:document.querySelector('main h2').textContent,
        evidence:[...document.querySelectorAll('main section')].map(section=>({
          title:section.querySelector('h2').textContent,
          timestamp:section.querySelector('small').textContent,
          excerpts:[...section.querySelectorAll('p')].map(p=>p.textContent),
          link:section.querySelector('a')?.getAttribute('href') ?? section.querySelector('button')?.textContent
        }))
      })`);
      console.log('RETRIEVAL',JSON.stringify({query,...results}));
    }
  }
  if (!connected) return;
  await route('/focus');
  const start = async()=>{
    await button('Start Focus Session');
    await field('dialog [name=title]','Synthetic focus test');
    await button('Start');
  };
  await button('Start Focus Session');
  await check('duration and cadence options require explicit start',
    "[...document.querySelector('[name=duration]').options].map(o=>o.value).join(',')==='5,15,30,60' && [...document.querySelector('[name=interval]').options].map(o=>o.value).join(',')==='10,15,30' && !document.querySelector('.recording')");
  await button('Cancel');
  await evaluate("navigator.mediaDevices.getDisplayMedia=async()=>{throw new DOMException('Denied','NotAllowedError')}");
  await start();
  await check('consent cancellation ends setup',"!document.querySelector('.recording') && document.querySelector('main').textContent.includes('cancelled')");
  const syntheticSharing = `navigator.mediaDevices.getDisplayMedia=async opts=>{
    if(opts.audio!==false) throw Error('Audio requested');
    const canvas=document.createElement('canvas');
    canvas.width=820;canvas.height=240;
    const ctx=canvas.getContext('2d');
    window.paint=message=>{
      ctx.fillStyle='white';ctx.fillRect(0,0,820,240);
      ctx.fillStyle='black';ctx.font='42px Arial';ctx.fillText(message,30,100);
    };
    window.stream=canvas.captureStream(10);
    setTimeout(()=>paint('HTTP 401 Unauthorized'),40);
    return stream;
  }`;
  await evaluate(syntheticSharing);
  await start();
  await wait("document.querySelector('.recording')?.textContent.includes('1 saved')");
  await button('Pause');
  await route('/timeline');
  await check('pause persists across pages',"document.querySelector('.recording').textContent.includes('Paused')");
  await button('Resume');
  await check('resume restores indicator',"document.querySelector('.recording').textContent.includes('Recording')");
  await action("paint('Cookie configuration')");
  await wait("document.querySelector('.recording')?.textContent.includes('2 saved')");
  await button('Stop');
  await wait("!!document.querySelector('.replay')");
  await check('stop releases tracks and opens review',"stream.getTracks().every(t=>t.readyState==='ended') && document.querySelectorAll('.filmstrip button').length===2");
  await button('Delete capture');
  await wait("document.querySelectorAll('.filmstrip button').length===1");
  await field('[name=next]','Review cookies');
  await button('Retain session');
  await wait("document.querySelector('.replay').textContent.includes('Saved session')");
  await check('session next step retained',"document.querySelector('.replay').textContent.includes('Review cookies')");
  await route('/ask');
  await click('header .mode');
  await ask('Which task should I resume?');
  await check('personal Ask only returns retained personal evidence',
    "document.querySelectorAll('main section').length===1 && document.querySelector('main section').textContent.includes('Review cookies')");
  await click('main section a');
  const retainedUrl=await evaluate('location.hash.slice(1)');
  await route('/privacy');
  await evaluate(`{
    const anchorClick=HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click=function(){
      if (this.download.startsWith('engram-focus-')) {
        window.focusBackup=fetch(this.href).then(response=>response.blob());
      } else anchorClick.call(this);
    };
  }`);
  await click('[aria-label="Export Synthetic focus test ZIP"]');
  await wait("!!window.focusBackup");
  await check('Privacy downloads a Focus ZIP',"focusBackup.then(blob=>blob.type==='application/zip' && blob.size>0)");
  await route(retainedUrl);
  await button('Delete session');
  await wait("!document.querySelector('.replay')");
  await route('/privacy');
  const restore = ()=>action(`focusBackup.then(blob=>{
    const files=new DataTransfer();
    files.items.add(new File([blob],'focus.zip',{type:'application/zip'}));
    const input=document.querySelector('input[accept=".zip,application/zip"]');
    input.files=files.files;
    input.dispatchEvent(new Event('change',{bubbles:true}));
  })`);
  await restore();
  await wait("document.querySelector('main').textContent.includes('Focus Session restored.')");
  await restore();
  await wait("document.querySelector('main').textContent.includes('This Focus Session is already in your library.')");
  await check('Privacy restores a session once',"document.querySelectorAll('[aria-label=\"Export Synthetic focus test ZIP\"]').length===1");
  await route(retainedUrl);
  await wait("document.querySelector('.viewer img')?.naturalWidth>0");
  await check('restored session replays screenshot, OCR and action',
    "document.querySelector('.evidence').textContent.includes('Cookie configuration') && document.querySelector('.replay').textContent.includes('Review cookies')");
  await button('Delete session');
  await wait("!document.querySelector('.replay')");
  await start();
  await wait("!!document.querySelector('.recording')");
  await action("stream.getVideoTracks()[0].dispatchEvent(new Event('ended'))");
  await wait("!!document.querySelector('.replay')");
  await check('stream revocation stops capture',"stream.getTracks().every(t=>t.readyState==='ended')");
  await button('Delete session');
  await wait("!document.querySelector('.replay')");
  await start();
  await wait("!!document.querySelector('.recording')");
  await button('Discard session');
  await check('discard releases stream',"!document.querySelector('.recording') && stream.getTracks().every(t=>t.readyState==='ended')");
  await start();
  await wait("!!document.querySelector('.recording')");
  await action("window.oldNow=Date.now; Date.now=()=>oldNow()+301000");
  await wait("!!document.querySelector('.replay')");
  await action("Date.now=oldNow");
  await check('expiry releases stream',"stream.getTracks().every(t=>t.readyState==='ended')");
  await button('Delete session');
  await wait("!document.querySelector('.replay')");
  await start();
  await wait("!!document.querySelector('.recording')");
  await action("window.dispatchEvent(new Event('pagehide'))");
  await check('page exit releases stream',"stream.getTracks().every(t=>t.readyState==='ended') && !document.querySelector('.recording')");
  await send('Page.reload');
  await wait("!!document.querySelector('main h1')");
  await route('/focus');
  await wait("document.querySelector('main').textContent.includes('Awaiting review')");
  await button('Review captures');
  await button('Delete session');
  await wait("!document.querySelector('.replay')");
  await evaluate(syntheticSharing);
  await evaluate(`{
    const fetchRequest=window.fetch;
    window.fetch=(url,...args)=>String(url).endsWith('/frame')
      ? Promise.resolve(Response.json({detail:'Focus storage limit reached.'},{status:507}))
      : fetchRequest(url,...args);
  }`);
  await start();
  await wait("!!document.querySelector('.replay') && document.querySelector('main').textContent.includes('Focus storage limit reached')");
  await check('storage failure ends sharing and opens review',
    "stream.getTracks().every(t=>t.readyState==='ended') && !document.querySelector('.recording') && document.querySelector('.replay').textContent.includes('No captures retained')");
  await button('Delete session');
  await wait("!document.querySelector('.replay')");
};
