import { spawnSync } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { lstatSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, join, resolve } from 'node:path'

const digest = value => createHash('sha256').update(value).digest('hex')
const windows = process.platform === 'win32'
const data = resolve(process.env.ENGRAM_DATA || join(
  process.env.LOCALAPPDATA || join(homedir(),'.local','share'), 'ENGRAM'
))
export const runsDir = join(data,'runs')

function git(cwd,...args) {
  const result = spawnSync('git',['--no-optional-locks',...args],{
    cwd, encoding:'utf8', timeout:3000, stdio:['ignore','pipe','ignore'], windowsHide:true
  })
  return result.status === 0 ? result.stdout : ''
}

export function repository(cwd=process.cwd()) {
  const root = resolve(git(cwd,'rev-parse','--show-toplevel').trim() || cwd)
  const commit = git(root,'rev-parse','--verify','HEAD').trim()
  return {root, repo:basename(root), repoId:digest(windows ? root.toLowerCase() : root), commit}
}

function safePath(root,path) {
  return path && !resolve(root,path).startsWith(data + (windows?'\\':'/')) &&
    !/(^|\/)(\.env\b|\.npmrc|\.ssh|secrets?|credentials|node_modules\b)|\.(pem|key|pfx|token)$|[\x00-\x1f]|(?:github_pat_|ghp_|sk-|AKIA)[\w-]{10,}/i.test(path)
}

// A snapshot only reads small changed files. Never follow a symlink or read a device.
function snapshot(root) {
  const paths = new Set([
    ...git(root,'ls-files','-z','--modified','--others','--exclude-standard').split('\0'),
    ...git(root,'diff','--cached','--name-only','--no-renames','-z').split('\0')
  ])
  let budget = 32 * 1024 ** 2
  return [...paths].filter(path=>safePath(root,path)).sort().slice(0,100).map(path=>{
    const file = join(root,path)
    let hash = ''
    try {
      const stat = lstatSync(file)
      if (stat.isFile() && stat.size <= budget) {
        budget -= stat.size
        hash = digest(readFileSync(file))
      }
    } catch { /* Deleted or unreadable file. */ }
    return {path,hash}
  })
}

function changed(root,previous,commit,files) {
  const changes = new Set()
  if (previous.commit !== commit && /^[a-f0-9]{40,64}$/.test(previous.commit) && commit) {
    for (const path of git(root,'diff','--name-only','--no-renames','-z',previous.commit,commit).split('\0')) {
      if (safePath(root,path)) changes.add(path)
    }
  }
  const before = new Map(previous.files.map(file=>[file.path,file.hash]))
  for (const {path,hash} of files) {
    if (before.get(path) !== hash) changes.add(path)
    before.delete(path)
  }
  return [...new Set([...changes,...before.keys()])].sort().slice(0,100)
}

function display([program,...args]) {
  const name = basename(program).replace(/\.(cmd|exe)$/i,'').toLowerCase()
  if (!/^(npm|npx|pnpm|yarn|node|python3?|pytest|cargo|go|make|mvn|gradle|dotnet|bun|deno|tsc|vitest)$/.test(name)) return 'command'
  const known = []
  for (const arg of args) {
    if (!/^(--test|test|run|check|build|lint|typecheck|ci|start|dev|test:e2e|test:unit)$/.test(arg)) break
    known.push(arg)
  }
  return [name,...known,...(known.length < args.length ? ['…'] : [])].join(' ')
}

export function begin(args) {
  const {root,repo,repoId,commit} = repository()
  const files = snapshot(root)
  const commandId = digest(JSON.stringify([resolve(process.cwd()),args]))
  return function record(run) {
    mkdirSync(runsDir,{recursive:true,mode:0o700})
    let item
    for (const name of readdirSync(runsDir)) {
      if (!/^[a-f0-9-]{36}\.json$/.test(name)) continue
      try {
        const file = join(runsDir,name)
        if (lstatSync(file).size > 2**21) continue
        const row = JSON.parse(readFileSync(file,'utf8'))
        if (row.version === 1 && name === row.id+'.json' && row.status === 'failed' &&
          row.commandId === commandId && row.repoId === repoId && row.runs?.length) {
          item = row
          break
        }
      } catch { /* A damaged record should not prevent a fresh investigation. */ }
    }
    if (!item && !run.exitCode) return
    item ??= {version:1,id:randomUUID(),repo,repoId,command:display(args),commandId,status:'failed',runs:[]}
    const previous = item.runs.at(-1)
    const changedPaths = previous ? changed(root,previous,commit,files) : []
    item.runs.push({...run,commit,files,changedPaths,runtime:process.version})
    if (!run.exitCode) item.status = 'candidate'
    const file = join(runsDir,item.id+'.json')
    const temp = file+'.'+randomUUID()+'.tmp'
    writeFileSync(temp,JSON.stringify(item,null,2),{mode:0o600,flag:'wx'})
    renameSync(temp,file)
    console.error('[ENGRAM]',item.status,item.id)
  }
}
