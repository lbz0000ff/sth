import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadDeployment } from '../../personal-agent-config.mjs'

export const bundle = fileURLToPath(new URL('../', import.meta.url))

export async function connect(deployment) {
  const { dshHome, web } = deployment ?? await loadDeployment()
  const stdout = await readFile(join(dshHome, 'web.stdout.log'), 'utf8')
  const launch = [...stdout.matchAll(/^dsh web: (https?:\/\/\S+)/gm)].at(-1)?.[1]
  if (!launch) throw new Error('Personal DSH startup URL is missing')
  const host = web.host.includes(':') ? `[${web.host}]` : web.host
  if (new URL(launch).hostname !== new URL(`http://${host}`).hostname) {
    throw new Error('DSH startup URL does not match the configured listener host')
  }
  const auth = await fetch(launch, { redirect: 'manual', signal: AbortSignal.timeout(5000) })
  if (auth.status !== 303) throw new Error(`Local startup authentication returned HTTP ${auth.status}`)
  const cookie = auth.headers.get('set-cookie')?.split(';', 1)[0]
  if (!cookie) throw new Error('DSH did not issue a local session cookie')

  return async (method, args = {}) => {
    const response = await fetch(new URL(`/api/${method}`, launch), {
      method: 'POST', headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ type: 'client-request', rpcId: randomUUID(), method, payload: { args } }),
      signal: AbortSignal.timeout(40_000),
    })
    if (!response.ok) throw new Error(`${method}: HTTP ${response.status}`)
    const { result } = await response.json()
    if (!result.ok) throw new Error(`${method}: ${result.error.code}: ${result.error.message}`)
    return result.value
  }
}

if (['install', 'status', 'enable'].includes(process.argv[2])) {
  const rpc = await connect()
  const result = process.argv[2] === 'install'
    ? await rpc('pluginManager/installBundle', { spec: bundle, options: { requestId: randomUUID() } })
    : process.argv[2] === 'enable'
      ? await rpc('pluginManager/setPluginEnabled', { id: 'include:personal-task-host', enabled: true })
      : (await rpc('pluginManager/listPlugins')).filter(item => String(item.entryId).includes('personal'))
        .map(({ meta, ...item }) => item)
  console.log(JSON.stringify(result, null, 2))
  if (result.application === 'failed') process.exitCode = 1
}
