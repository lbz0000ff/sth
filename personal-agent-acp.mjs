import { spawn } from 'node:child_process'
import { statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { Readable, Writable } from 'node:stream'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = fileURLToPath(new URL('.', import.meta.url))
const source = join(root, 'deepseek-harness')
const dshHome = join(root, 'personal-agent-home')
const workspace = join(root, 'personal-agent-workspace', 'deepseek-harness', 'default-workspace')

function withTimeout(operation, milliseconds, label) {
  let timer
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} timed out`)), milliseconds)
  })
  return Promise.race([operation, timeout]).finally(() => clearTimeout(timer))
}

async function run(input, checkOnly) {
  for (const directory of [dshHome, workspace]) {
    if (!statSync(directory).isDirectory()) throw new Error(`Expected a directory: ${directory}`)
  }
  const require = createRequire(join(source, 'packages', 'subagent', 'subagent-acp', 'package.json'))
  const sdk = await import(pathToFileURL(require.resolve('@agentclientprotocol/sdk')).href)
  const { client, methods, ndJsonStream, PROTOCOL_VERSION } = sdk
  const child = spawn(process.execPath, ['--import', 'tsx/esm', 'apps/cli/src/bin.ts', '--profile', 'acp'], {
    cwd: source,
    env: { ...process.env, DSH_HOME: dshHome, DSH_PERMISSION_MODE: 'read-only' },
    stdio: ['pipe', 'pipe', 'inherit'],
    windowsHide: true,
  })
  const exited = new Promise(resolve => {
    child.once('error', error => resolve(error))
    child.once('close', (code, signal) => resolve(new Error(`DSH ACP exited (${signal ?? code})`)))
  })
  const request = (method, params, milliseconds) => withTimeout(Promise.race([
    agent.request(method, params),
    exited.then(error => { throw error }),
  ]), milliseconds, method.method ?? 'ACP request')

  let sessionId
  const response = []
  const app = client({ name: 'personal-dsh-codex-bridge' })
    .onNotification(methods.client.session.update, async ({ params }) => {
      const { update } = params
      if (params.sessionId === sessionId && update.sessionUpdate === 'agent_message_chunk' &&
          update.content.type === 'text') {
        response.push(update.content.text)
      }
    })
    .onRequest(methods.client.session.requestPermission, async () => ({ outcome: { outcome: 'cancelled' } }))
  const { agent } = app.connect(ndJsonStream(Writable.toWeb(child.stdin), Readable.toWeb(child.stdout)))

  try {
    const server = await request(methods.agent.initialize, {
      protocolVersion: PROTOCOL_VERSION,
      clientCapabilities: {},
    }, 45_000)
    if (server.protocolVersion !== PROTOCOL_VERSION) throw new Error('Unsupported ACP protocol version')

    const session = await request(methods.agent.session.new, { cwd: workspace, mcpServers: [] }, 30_000)
    sessionId = session.sessionId
    if (!sessionId) throw new Error('DSH did not return a session ID')

    const route = { dshHome, workspace, profile: 'acp', protocolVersion: server.protocolVersion, sessionId }
    if (checkOnly) return route

    const result = await request(methods.agent.session.prompt, {
      sessionId,
      prompt: [{ type: 'text', text: input }],
    }, 120_000)
    const text = response.join('')
    if (result.stopReason !== 'end_turn' || !text.trim()) {
      throw new Error(`No complete DSH response (stopReason: ${result.stopReason}, session: ${sessionId})`)
    }
    return { ...route, stopReason: result.stopReason, text }
  } finally {
    try {
      if (sessionId) await request(methods.agent.session.close, { sessionId }, 5_000)
    } finally {
      child.stdin.end()
      const cleanup = setTimeout(() => child.kill(), 2_000)
      try { await exited } finally { clearTimeout(cleanup) }
    }
  }
}

const args = process.argv.slice(2)
const checkOnly = args.length === 1 && args[0] === '--check'
if (!args.join(' ').trim()) {
  console.error('Usage: node personal-agent-acp.mjs --check | "<task>"')
  process.exitCode = 2
} else {
  try {
    console.log(JSON.stringify(await run(args.join(' '), checkOnly), null, 2))
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error))
    process.exitCode = 1
  }
}
