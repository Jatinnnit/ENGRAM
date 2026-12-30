const $=id=>document.getElementById(id), ext=!!globalThis.chrome?.tabs?.query
const samples=[
 ['Debug the login error','The callback returned 401 after refresh. Next step — inspect the cookie path and SameSite setting.',['https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Status/401','https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Set-Cookie']],
 ['Train a spam classifier','Compare Naive Bayes predictions with the confusion matrix. Check false positives before changing the threshold.',['https://scikit-learn.org/stable/modules/naive_bayes.html','https://scikit-learn.org/stable/modules/model_evaluation.html']],
 ['Design the project gallery','Test a responsive grid on mobile before choosing the final card size.',['https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_grid_layout']]
].map(([title,note,urls],i)=>({title,note,urls,time:Date.now()-(i+1)*3600000}))
function loadSessions(){
 try{
 let saved=JSON.parse(localStorage.getItem('engram')||'[]')
 if(!Array.isArray(saved)||!saved.every(r=>r&&typeof r.title==='string'&&typeof r.note==='string'&&Array.isArray(r.urls)&&r.urls.length&&r.urls.every(u=>typeof u==='string'&&valid(u))&&Number.isFinite(r.time)&&Number.isFinite(new Date(r.time).getTime())&&(!r.img||typeof r.img==='string'&&/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(r.img))))throw new Error('Invalid saved sessions')
 return saved
 }catch{
 alert('Saved sessions could not be read. Existing storage has not been changed. Sample data is available; saving a new session will replace unreadable data. Check browser storage settings if this continues.')
 return []
 }
}
let data=loadSessions(), demo=!data.length
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
function valid(s){try{let u=new URL(s);return ['http:','https:'].includes(u.protocol)&&!u.username&&!u.password}catch{return false}}
function persist(next){try{localStorage.engram=JSON.stringify(next);data=next;return true}catch{alert('Storage full. Remove the screenshot or delete an older session.');return false}}
function modal(title,html){$('heading').textContent=title;$('body').innerHTML=html;$('box').showModal()}
$('closebox').onclick=()=>$('box').close()
$('statusline').textContent=ext?'EXTENSION · LOCAL':'WEB · LOCAL'
function mode(sample){demo=sample;$('find').value='';render()}
$('mine').onclick=()=>mode(false);$('demo').onclick=()=>mode(true)
$('find').oninput=$('order').onchange=render
function render(){
 $('mine').classList.toggle('active',!demo);$('demo').classList.toggle('active',demo)
 let words=$('find').value.toLowerCase().trim().split(/\s+/)
 let rows=(demo?samples:data).filter(r=>words.every(w=>[r.title,r.note,...r.urls].join(' ').toLowerCase().includes(w)))
 if($('order').selectedIndex)rows.reverse()
 $('notice').textContent=(demo?'Sample data · Try “login error”, then review the tabs.':'Personal library · Saved only in this browser.')+'   •   '+rows.length+' found'
 $('cards').replaceChildren()
 if(!rows.length)$('cards').textContent='No matching sessions. Clear the search or save a workspace.'
 for(let r of rows){
 let card=document.createElement('article')
 card.innerHTML='<small>'+new Date(r.time).toLocaleString()+' · '+r.urls.length+' TABS</small><h2>'+esc(r.title)+'</h2><p>'+esc(r.note)+'</p><small>'+esc([...new Set(r.urls.map(u=>new URL(u).hostname))].join('  /  '))+'</small><br><div class=row><button>Review & resume ↗</button><span></span>'+(!demo?'<button>Delete</button>':'')+'</div>'
 card.querySelector('button').onclick=()=>review(r)
 if(!demo)card.querySelectorAll('button')[1].onclick=()=>{if(confirm('Delete this session permanently?')&&persist(data.filter(x=>x!==r)))render()}
 $('cards').append(card)
 }}
function review(r){
 modal(r.title,'<p>'+esc(r.note)+'</p>'+(r.img?'<img alt="Saved snapshot">':'')+r.urls.map(u=>'<label><input type=checkbox checked> <a target=_blank rel=noreferrer href="'+esc(u)+'">'+esc(u)+'</a></label>').join('')+'<button class=primary id=resume>Open selected tabs</button><p>Web browsers may block multiple tabs. Each link also opens individually.</p>')
 if(r.img)$('body').querySelector('img').src=r.img
 $('resume').onclick=()=>{for(let [i,c] of [...$('body').querySelectorAll('input')].entries())if(c.checked&&valid(r.urls[i])){if(ext)chrome.tabs.create({url:r.urls[i],active:false});else window.open(r.urls[i],'_blank','noopener,noreferrer')}}
}
$('add').onclick=()=>{
 modal('Save workspace','<label>Task<input id=task placeholder="Debug the login error"></label><label>Where did you stop?<textarea id=notes placeholder="What did you try? What comes next?"></textarea></label>'+(ext?'<button id=importer>List tabs to choose from</button><div id=choices></div>':'')+'<label>Page links · one per line<textarea id=links placeholder="https://example.org"></textarea></label><p>Check links for private tokens. Only save pages you trust.</p><img hidden id=shot alt="Snapshot preview"><div class=row><button id=snap>Capture one frame</button><span></span><button class=primary id=save>Save session</button></div>')
 if(ext)$('importer').onclick=async()=>{
 let tabs=await chrome.tabs.query({currentWindow:true})
 $('choices').innerHTML=tabs.filter(t=>valid(t.url)).map(t=>'<label><input type=checkbox value="'+esc(t.url)+'">'+esc(t.title)+' · '+esc(new URL(t.url).hostname)+'</label>').join('')}
 let shot=$('shot'),snap=$('snap')
 snap.onclick=async()=>{
 if(!shot.hidden){shot.hidden=true;shot.removeAttribute('src');snap.textContent='Capture one frame';return}
 let stream
 try{stream=await navigator.mediaDevices.getDisplayMedia({video:true,audio:false})
 let v=document.createElement('video');v.srcObject=stream;await v.play()
 let canvas=document.createElement('canvas');canvas.width=Math.min(v.videoWidth,1280);canvas.height=v.videoHeight*canvas.width/v.videoWidth
 canvas.getContext('2d').drawImage(v,0,0,canvas.width,canvas.height)
 shot.src=canvas.toDataURL('image/jpeg',.75);shot.hidden=false;snap.textContent='Remove snapshot'
 }catch{alert('Capture cancelled or unavailable. You can still save links.')}finally{stream?.getTracks().forEach(t=>t.stop())}}
 $('save').onclick=()=>{
 let title=$('task').value.trim(),note=$('notes').value.trim(),urls=[...new Set([...$('links').value.split(/\s+/).filter(Boolean),...[...document.querySelectorAll('#choices input:checked')].map(c=>c.value)])]
 if(!title||!urls.length||!urls.every(valid))return alert('Enter a task and at least one valid HTTP or HTTPS link without embedded credentials.')
 if(persist([{title,note,urls,time:Date.now(),img:shot.hidden?'':shot.src},...data])){$('box').close();mode(false)}
 }}
render()
