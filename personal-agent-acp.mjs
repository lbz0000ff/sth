import { spawn } from 'node:child_process'
import { statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join, resolve } from 'node:path'
import { Readable, Writable } from 'node:stream'
import { pathToFileURL } from 'node:url'
import { deploymentEnv, dshCliArgs, loadDeployment } from './personal-agent-config.mjs'

function withTimeout(operation, milliseconds, label) {
  let timer
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} timed out`)), milliseconds)
  })
  return Promise.race([operation, timeout]).finally(() => clearTimeout(timer))
}

export async function runAcp({
  input, checkOnly = false, deployment, patch, model, images = [], launcher, resumeSessionId, mcpServers = [],
}) {
  const { dshSource: source, dshHome, workspace } = deployment
  for (const directory of [dshHome, workspace]) {
    if (!statSync(directory).isDirectory()) throw new Error(`Expected a directory: ${directory}`)
  }
  const require = createRequire(join(source, 'packages', 'subagent', 'subagent-acp', 'package.json'))
  const sdk = await import(pathToFileURL(require.resolve('@agentclientprotocol/sdk')).href)
  const { client, methods, ndJsonStream, PROTOCOL_VERSION } = sdk
  const args = [...(launcher?.args ?? dshCliArgs), '--profile', 'acp']
  if (patch) args.push('--patch', patch)
  const child = spawn(launcher?.command ?? process.execPath, args, {
    cwd: source,
    env: { ...deploymentEnv(deployment), ...launcher?.env, DSH_PERMISSION_MODE: 'read-only' },
    stdio: ['pipe', 'pipe', 'inherit'],
    windowsHide: true,
  })
  const exited = new Promise(resolve => {
    child.once('error', error => resolve(error))
    child.once('close', (code, signal) => resolve(new Error(`DSH ACP exited (${signal ?? code})`)))
  })
  const request = async (method, params, milliseconds) => {
    const label = typeof method === 'string' ? method : method.method ?? 'ACP request'
    try {
      return await withTimeout(Promise.race([
        agent.request(method, params),
        exited.then(error => { throw error }),
      ]), milliseconds, label)
    } catch (error) {
      throw new Error(`${label}: ${error.message}`, { cause: error })
    }
  }

  let sessionId
  const response = []
  const toolCalls = new Map()
  const app = client({ name: 'personal-dsh-codex-bridge' })
    .onNotification(methods.client.session.update, async ({ params }) => {
      const { update } = params
      if (params.sessionId !== sessionId) return
      if (update.sessionUpdate === 'agent_message_chunk' && update.content.type === 'text') {
        response.push(update.content.text)
      }
      if (update.sessionUpdate === 'tool_call') {
        toolCalls.set(update.toolCallId, { name: update.title, status: update.status })
      }
      if (update.sessionUpdate === 'tool_call_update' && update.status && toolCalls.has(update.toolCallId)) {
        toolCalls.get(update.toolCallId).status = update.status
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
    if (images.length && !server.agentCapabilities?.promptCapabilities?.image) {
      throw new Error('This ACP connection does not advertise image prompts')
    }

    const params = { cwd: workspace, mcpServers }
    if (resumeSessionId && !server.agentCapabilities?.sessionCapabilities?.resume) {
      throw new Error('This DSH version does not advertise ACP session/resume')
    }
    const session = resumeSessionId
      ? await request(methods.agent.session.resume, { ...params, sessionId: resumeSessionId }, 30_000)
      : await request(methods.agent.session.new, params, 30_000)
    sessionId = resumeSessionId ?? session.sessionId
    if (!sessionId) throw new Error('DSH did not return a session ID')

    const route = { dshHome, workspace, profile: 'acp', protocolVersion: server.protocolVersion, sessionId }
    if (model) {
      const value = JSON.stringify([model.provider, model.id])
      const choice = session.configOptions?.find(option => option.category === 'model')
      const advertised = choice?.options.flatMap(option => option.options ?? [option])
      if (!advertised?.some(option => option.value === value)) {
        throw new Error(`ACP did not advertise ${model.provider}/${model.id}`)
      }
      const selected = await request(methods.agent.session.setConfigOption, {
        sessionId, configId: choice.id, value,
      }, 15_000)
      if (selected.configOptions.find(option => option.id === choice.id)?.currentValue !== value) {
        throw new Error('ACP did not select the requested model')
      }
      route.model = model
    }
    if (checkOnly) return route

    const result = await request(methods.agent.session.prompt, {
      sessionId,
      prompt: [{ type: 'text', text: input }, ...images],
    }, mcpServers.length ? 240_000 : 120_000)
    const text = response.join('')
    if (result.stopReason !== 'end_turn' || !text.trim()) {
      throw new Error(`No complete DSH response (stopReason: ${result.stopReason}, session: ${sessionId})`)
    }
    return { ...route, stopReason: result.stopReason, text, ...(mcpServers.length ? { toolCalls: [...toolCalls.values()] } : {}) }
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

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const args = process.argv.slice(2)
  const input = args.join(' ')
  const checkOnly = args.length === 1 && args[0] === '--check'
  if (!input.trim()) {
    console.error('Usage: node personal-agent-acp.mjs --check | "<task>"')
    process.exitCode = 2
  } else {
    try {
      console.log(JSON.stringify(await runAcp({ input, checkOnly, deployment: await loadDeployment() }), null, 2))
    } catch (error) {
      console.error(error instanceof Error ? error.message : String(error))
      process.exitCode = 1
    }
  }
}
