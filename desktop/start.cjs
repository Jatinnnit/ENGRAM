const {spawn}=require('node:child_process')
const {existsSync}=require('node:fs')
const path=require('node:path')
const root=path.resolve(__dirname,'..')
const children=[]
function launch(file,args){
  const child=spawn(file,args,{cwd:root,windowsHide:!args.includes('desktop/main.cjs'),stdio:'inherit'})
  children.push(child)
  child.on('error',e=>console.error(e.message))
  return child
}
function cleanup(){for(const child of children)if(child.exitCode===null)child.kill()}
const headers={'Sec-Fetch-Site':'same-origin','X-Engram-Request':'1'}
async function ready(route){
  try{
    const response=await fetch('http://127.0.0.1:8765/'+route,{headers,signal:AbortSignal.timeout(2500)})
    return response.ok && response.headers.get('content-type')?.includes('application/json')
  }catch{return false}
}
async function start(){
  if(!await ready('debug-cases/')){
    const web=launch(process.execPath,['node_modules/vite/bin/vite.js'])
    for(let i=0;i<60;i++){
      if(await ready('debug-cases/'))break
      if(web.exitCode!==null||i===59)throw Error('Local ENGRAM web service unavailable. Check port 8765.')
      await new Promise(r=>setTimeout(r,500))
    }
  }
  const python=path.join(root,'backend/.venv',process.platform==='win32'?'Scripts/python.exe':'bin/python')
  if(existsSync(python)&&!await ready('engine/health')){
    launch(python,['-m','uvicorn','backend.api:create_app','--factory','--host','127.0.0.1','--port','8766','--no-access-log'])
  }
  const desktop=launch(require('electron'),['desktop/main.cjs'])
  desktop.once('close',cleanup)
}
process.on('SIGINT',cleanup)
process.on('SIGTERM',cleanup)
start().catch(e=>{console.error(e);cleanup();process.exitCode=1})
