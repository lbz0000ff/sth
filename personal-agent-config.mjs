import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { isIP } from 'node:net'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const defaultConfig = fileURLToPath(new URL('./.personal-agent.local.json', import.meta.url))
const HOSTNAME_RE = /^(?=.{1,253}$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*$/i

export const dshCliArgs = ['--import', 'tsx/esm', 'apps/cli/src/bin.ts']

export function resolveDshCliArgs(dshSource, runtimeMode = 'auto') {
  const builtEntry = join(dshSource, 'apps', 'cli', 'lib', 'bin.js')
  const sourceEntry = join(dshSource, 'apps', 'cli', 'src', 'bin.ts')
  if (runtimeMode === 'built') {
    if (!existsSync(builtEntry)) throw new Error(`Built DSH CLI entry is missing at ${builtEntry}. Run pnpm run build:artifacts first.`)
    return ['apps/cli/lib/bin.js']
  }
  if (runtimeMode === 'source') {
    if (!existsSync(sourceEntry)) throw new Error(`DSH source CLI entry is missing at ${sourceEntry}.`)
    return dshCliArgs
  }
  if (existsSync(builtEntry)) return ['apps/cli/lib/bin.js']
  return dshCliArgs
}

function isValidListenHost(host) {
  return typeof host === 'string' && host.trim() === host && host.length > 0 && (isIP(host) !== 0 || HOSTNAME_RE.test(host))
}

export async function loadDeployment() {
  const configPath = resolve(process.env.PERSONAL_AGENT_CONFIG || defaultConfig)
  let value
  try {
    value = JSON.parse(await readFile(configPath, 'utf8'))
  } catch (error) {
    throw new Error(error.code === 'ENOENT'
      ? `Missing deployment config ${configPath}. Copy personal-agent.example.json or set PERSONAL_AGENT_CONFIG.`
      : `Could not load deployment config ${configPath}: ${error.message}`, { cause: error })
  }
  const directory = key => {
    const path = value?.[key]
    if (typeof path !== 'string' || !path.trim()) throw new Error(`Deployment field ${key} must be a path`)
    return resolve(dirname(configPath), path)
  }
  const dshSource = directory('dshSource')
  const dshHome = directory('dshHome')
  const workspace = directory('workspace')
  for (const [left, right] of [[dshSource, dshHome], [dshSource, workspace], [dshHome, workspace]]) {
    if (contains(left, right) || contains(right, left)) throw new Error('DSH source, home, and workspace directories must be separate')
  }
  const { host, port, publicUrl } = value.web ?? {}
  if (!isValidListenHost(host) || !Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('web.host must be a valid IP address or hostname and web.port must be between 1 and 65535')
  }
  if (publicUrl !== undefined && (typeof publicUrl !== 'string' || !/^https?:\/\/\S+$/i.test(publicUrl.trim()))) {
    throw new Error('web.publicUrl must be an absolute http(s):// URL when provided')
  }
  const runtimeMode = value.runtimeMode ?? 'auto'
  if (!['auto', 'built', 'source'].includes(runtimeMode)) {
    throw new Error('runtimeMode must be one of "auto", "built", or "source"')
  }
  const cliArgs = resolveDshCliArgs(dshSource, runtimeMode)
  return {
    dshSource,
    dshHome,
    workspace,
    runtimeMode,
    cliArgs,
    web: {
      host,
      port,
      ...(publicUrl ? { publicUrl: publicUrl.trim() } : {}),
    },
  }
}

function contains(parent, path) {
  const difference = relative(parent, path)
  return difference !== '..' && !difference.startsWith(`..${sep}`) && !isAbsolute(difference)
}

export function deploymentEnv({ dshHome, workspace }) {
  return { ...process.env, DSH_HOME: dshHome, DSH_PERSONAL_WORKSPACE: workspace }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url) && process.argv[2] === '--print') {
  try {
    console.log(JSON.stringify(await loadDeployment()))
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
