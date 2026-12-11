import { readFile } from 'node:fs/promises'
import { isIP } from 'node:net'
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const defaultConfig = fileURLToPath(new URL('./.personal-agent.local.json', import.meta.url))

export const dshCliArgs = ['--import', 'tsx/esm', 'apps/cli/src/bin.ts']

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
  const { host, port } = value.web ?? {}
  if (typeof host !== 'string' || !isIP(host) || host === '0.0.0.0' || host === '::' ||
      !Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('web.host must be a concrete IP address and web.port must be between 1 and 65535')
  }
  return { dshSource, dshHome, workspace, web: { host, port } }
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
