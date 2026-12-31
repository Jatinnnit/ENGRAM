interface ErrorDescription {
  key: string
  status?: string
  route?: string
  method?: string
  cause?: string
  ambiguous?: boolean
}

function cleanLines(text: string) {
  return text.normalize('NFKC')
    .replace(/\x1b\[[\d;]*m/g,'')
    .replace(/\\/g,'/')
    .replace(/\b(?:\d{4}-\d\d-\d\d[T ])?\d\d:\d\d:\d\d(?:[.,]\d+)?(?:Z|[+-]\d\d:\d\d)?/gi,' ')
    .replace(/\b(?:request|trace|correlation)[_-]?id[=: ]+[\w.-]+/gi,' ')
    .replace(/\b[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}\b/gi,'{id}')
    .replace(/\b0x[0-9a-f]{6,}\b/gi,'{address}')
    .split(/\r?\n/)
    .map(line => line.trim().replace(/^(?:\[\s*\]\s*|\[(?:error|warn|info|debug)\]\s*)+/i,''))
    .filter(line => line && !/^(?:at\s|File "|Traceback |Node\.js v|Require stack:|- [a-z]?:?\/)/i.test(line))
}

// Keep identifiers, packages, ports and error codes. Discard machine-specific
// source directories and line numbers, retaining the file that failed.
function canonical(line: string) {
  return line
    .replace(/(?:file:\/\/\/|[a-z]:\/|\/(?:home|Users|var|tmp|opt|app|srv|workspace|build|src|usr)\/)(?:[\w.@+-]+\/)*([\w.@+-]+)(?=[:\s'",)]|$)/gi,' $1')
    .replace(/(\.[a-z]{1,8})(?:(?::\d+){1,2}\b|\(\d+,\s*\d+\))/gi,'$1')
    .replace(/\b(?:line|column|position)\s+\d+\b/gi,' ')
    .replace(/\s+at\s+\S+:\d+:\d+.*$/i,'')
    .replace(/['"‘’“”]/g,'')
    .toLowerCase().match(/[\p{L}\p{N}_@]+(?:[./+-][\p{L}\p{N}_@]+)*/gu)?.join(' ') ?? ''
}

const statusPattern = /(?:\b(?:http(?:\/\d(?:\.\d)?)?|status(?: code)?)\s*[:=]?\s*|^|(?:^|\s)\/\S+\s+)([45]\d\d)(?!\d)/i
const requestPattern = /\b(GET|POST|PUT|DELETE|PATCH|OPTIONS|HEAD)\s+(?:https?:\/\/[^/\s]+)?(\/[^\s?#,;:()]*)/i
const boilerplate = /^(?:(?:unauthorized|forbidden|not found|bad request|internal server error|service unavailable|gateway timeout|bad gateway|too many requests|login failed|error)\b\s*)+/
const diagnostic = /\b(?:[\w.]+(?:error|exception)|error|err_[a-z_]+|ts\d{4}|econnrefused|enoent|eacces|etimedout|eaddrinuse|connection refused)\b/i
// The CLI deliberately omits free-form output. Multiple broad labels still
// cannot identify the failing test, module, property or operation.
const generic = /^(?:\w*(?:error|exception)|err_[a-z_]+|ts\d+|econnrefused|eaddrinuse|enoent|eacces|etimedout|enotfound|module_not_found|cannot find module|cannot read properties of undefined|is not a function|is not defined|unexpected token|connection refused|permission denied|failed|unknown error|something went wrong|build failed|command failed(?: exit \d+)?)$/

export function describeError(text: string): ErrorDescription {
  const lines = cleanLines(text)
  const index = lines.findIndex(line => statusPattern.test(line))
  if (index >= 0) {
    const line = lines[index]
    const found = line.match(statusPattern)!
    const status = found[1]
    const request = line.match(requestPattern) ?? lines[index-1]?.match(requestPattern)
    const method = request?.[1].toUpperCase()
    const route = request?.[2].replace(/\/\d+(?=\/|$)/g,'/{id}')
    const rest = line.slice(found.index! + found[0].length).replace(requestPattern,'')
    const detail = canonical(rest).replace(boilerplate,'').trim()
    const cause = detail || canonical(lines[index+1] ?? '').replace(boilerplate,'').trim()
    return {
      key:['HTTP',status,method,route,cause].filter(Boolean).join(' '),
      status,method,route,cause,
      ambiguous: lines.slice(index+1).some(value => statusPattern.test(value))
    }
  }

  const typed = lines.filter(line => diagnostic.test(line))
  // Avoid assigning a specific cause when a stack contains competing failures.
  const signals = typed.length ? typed : lines.slice(0,1)
  const key = signals.map(canonical).join(' | ')
  const ambiguous = signals.some(line => line.split('·').every(label => generic.test(canonical(label))))
  return {key,ambiguous}
}

/** Canonical local comparison text. This can contain user data. */
export function fingerprint(text: string): string {
  return describeError(text).key
}

// Compare a diagnostic without storing free-form terminal output.
export async function diagnosticDigest(text:string) {
  const lines=cleanLines(text).filter(line=>/\b(?:[\w.]+(?:Error|Exception)|Error|TS\d{4,5})\b/i.test(line) &&
    !/^(?:npm|pnpm|yarn)\s+(?:err!|error)/i.test(line))
  const signatures=new Set(lines.map(line=>describeError(line)).filter(d=>!d.ambiguous && d.key.length>=10).map(d=>d.key))
  if(signatures.size!==1 || !globalThis.crypto?.subtle) return
  const bytes=new TextEncoder().encode([...signatures][0])
  const hash=await crypto.subtle.digest('SHA-256',bytes)
  return Array.from(new Uint8Array(hash),byte=>byte.toString(16).padStart(2,'0')).join('')
}

export function compareErrors(query: ErrorDescription, saved: ErrorDescription) {
  if (query.status !== saved.status) return
  if (!query.status) {
    if (query.key !== saved.key || query.key.length < 6 || query.ambiguous || saved.ambiguous) return
    return {kind:'strong' as const, reason:'The normalized error matches, including “'+query.key.slice(0,90)+'”.'}
  }
  const status = 'HTTP '+query.status
  const conflict = query.route && saved.route && (query.route !== saved.route || query.method !== saved.method)
  const sameCause = query.cause && query.cause === saved.cause && query.cause.split(' ').length >= 2
  const sameRequest = query.route && query.route === saved.route && !query.cause
  if (!conflict && !query.ambiguous && !saved.ambiguous && (sameCause || sameRequest)) {
    return {kind:'strong' as const, reason:status+' and '+(sameCause ? '“'+query.cause!.slice(0,90)+'”' : query.method+' '+query.route)+' match.'}
  }
  const detail = conflict ? 'The requests differ.' : query.cause && saved.cause && query.cause !== saved.cause
    ? 'The reported causes differ.' : 'There is too little evidence to confirm the cause.'
  return {kind:'caution' as const,reason:status+' matches. '+detail}
}
