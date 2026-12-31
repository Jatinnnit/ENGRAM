#!/usr/bin/env node
import { spawn } from 'node:child_process'
import { existsSync, lstatSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { constants } from 'node:os'
import { dirname, join } from 'node:path'
import { stripVTControlCharacters } from 'node:util'
import { begin, repository } from './run-state.mjs'
import { diagnosticDigest } from '../src/services/fingerprint.ts'

// Never retain free-form command output. A diagnostic can echo arguments, credentials or source.
function diagnostic(output,code) {
  const text = stripVTControlCharacters(output)
  const signatures = text.match(/\b(?:TS\d{4,5}|ERR_(?:ASSERTION|MODULE_NOT_FOUND|INVALID_ARG_TYPE|OUT_OF_RANGE|INVALID_URL)|ECONNREFUSED|EADDRINUSE|ENOENT|EACCES|ETIMEDOUT|ENOTFOUND|MODULE_NOT_FOUND|AssertionError|TypeError|ReferenceError|SyntaxError|ValueError|KeyError|ModuleNotFoundError|ImportError|RangeError|AttributeError|Cannot find module|Cannot read properties of undefined|is not a function|is not defined|Unexpected token|connection refused|permission denied|[45]\d\d (?:Unauthorized|Forbidden|Not Found|Internal Server Error))\b/gi)
  return signatures ? [...new Set(signatures)].slice(0,4).join(' · ') : 'Command failed (exit '+code+')'
}

function invocation([program,...args]) {
  if (process.platform === 'win32' && /^npm(?:\.cmd)?$/i.test(program)) {
    const cli = join(dirname(process.execPath),'node_modules','npm','bin','npm-cli.js')
    if (!existsSync(cli)) throw new Error('npm CLI missing beside Node.js.')
    return [process.execPath,[cli,...args]]
  }
  return [program,args]
}

async function run(args) {
  const [file,argv] = invocation(args)
  let record
  try { record = begin(args) } catch { console.error('[ENGRAM] Git snapshot unavailable.') }
  const time = Date.now()
  const start = performance.now()
  const child = spawn(file,argv,{stdio:['inherit','pipe','pipe'],shell:false})
  let tail = ''
  for (const stream of ['stdout','stderr']) {
    child[stream].on('data',chunk=>{ tail = (tail+chunk.toString()).slice(-32768) })
    child[stream].pipe(process[stream],{end:false})
  }
  const exitCode = await new Promise(resolve=>{
    child.once('error',e=>{
      console.error('[ENGRAM] Unable to start command:',e.code)
      resolve(e.code === 'ENOENT' ? 127 : 126)
    })
    child.once('close',(code,signal)=>resolve(code ?? 128+(constants.signals[signal] || 0)))
  })
  process.exitCode = exitCode
  const duration = Math.round(performance.now()-start)
  try {
    record?.({time,duration,exitCode,error:exitCode ? diagnostic(tail,exitCode) : '',
      diagnosticHash:exitCode?await diagnosticDigest(tail):undefined})
  } catch { console.error('[ENGRAM] Could not save run locally.') }
}

async function share(file) {
  const {importCapsule,exportCapsule} = await import('../src/services/incidents.ts')
  const stat = lstatSync(file)
  if (!stat.isFile() || stat.size > 65536) throw new Error('Choose a reviewed JSON file up to 64 KiB.')
  const capsule = importCapsule(readFileSync(file,'utf8'))
  const json = exportCapsule(capsule)
  let directory = repository().root
  for (const part of ['.engram','capsules']) {
    directory = join(directory,part)
    if (!existsSync(directory)) mkdirSync(directory,{mode:0o700})
    if (!lstatSync(directory).isDirectory()) throw new Error('Invalid capsule directory.')
  }
  const name = capsule.id+'.json'
  writeFileSync(join(directory,name),json,{flag:'wx',mode:0o600})
  console.log('Review .engram/capsules/'+name+' before committing.')
}

const [action,...args] = process.argv.slice(2)
try {
  if (action === 'run' && args.length) await run(args)
  else if (action === 'share' && args.length === 1) await share(args[0])
  else {
    console.error('Usage: engram run <command> [args...] | engram share <reviewed-capsule.json>')
    process.exitCode = 2
  }
} catch (error) {
  console.error('[ENGRAM]',error.message)
  process.exitCode = 1
}

