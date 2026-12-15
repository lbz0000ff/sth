import { mkdir, mkdtemp, open, readFile, realpath, rm, unlink, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { homedir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { loadDeployment } from './personal-agent-config.mjs'
import { runAcp } from './personal-agent-acp.mjs'

const model = { provider: 'uuapi-gemini', id: 'gemini-4-neon' }

async function readReviewState(filename) {
  try {
    return JSON.parse(await readFile(filename, 'utf8'))
  } catch (error) {
    if (error.code === 'ENOENT') return null
    throw error
  }
}

function desktopLauncher(executable) {
  return {
    command: executable,
    args: ['--expose-internals', join(dirname(executable),
      'resources/app.asar/dsh/node_modules/@deepseek-ai/dsh-desktop-host/lib/cli.js')],
    env: { ELECTRON_RUN_AS_NODE: '1' },
  }
}

async function run() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      'desktop-home': { type: 'string' },
      'desktop-review': { type: 'boolean' },
      'desktop-exe': { type: 'string' },
      'inspect-frontend': { type: 'boolean' },
      'prompt-file': { type: 'string' },
      image: { type: 'string', multiple: true, default: [] },
    },
  })
  const input = values['prompt-file'] ? await readFile(values['prompt-file'], 'utf8') : positionals.join(' ')
  if (!input.trim()) throw new Error('Pass a prompt or --prompt-file <path>')
  const images = await Promise.all(values.image.map(async filename => {
    const bytes = await readFile(filename)
    if (!bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) {
      throw new Error(`Expected a PNG image: ${filename}`)
    }
    return { type: 'image', mimeType: 'image/png', data: bytes.toString('base64') }
  }))
  if (values['desktop-exe'] && !values['desktop-review']) {
    throw new Error('--desktop-exe requires --desktop-review')
  }
  const { dshSource, dshHome } = await loadDeployment()
  const mcpServers = values['inspect-frontend'] ? [{
    name: 'personal_frontend',
    command: process.execPath,
    args: [fileURLToPath(new URL('./personal-frontend-mcp.mjs', import.meta.url))],
    env: process.env.PERSONAL_AGENT_CONFIG
      ? [{ name: 'PERSONAL_AGENT_CONFIG', value: resolve(process.env.PERSONAL_AGENT_CONFIG) }]
      : [],
  }] : []
  const parent = await realpath(dshHome)
  const stateFile = join(parent, 'gemini-desktop-review.json')
  const lockFile = join(parent, 'gemini-desktop-review.lock')
  let lock
  if (values['desktop-review']) {
    try {
      lock = await open(lockFile, 'wx', 0o600)
    } catch (error) {
      if (error.code === 'EEXIST') throw new Error('Another Gemini desktop review command holds the local lock')
      throw error
    }
  }
  try {
    const state = values['desktop-review'] ? await readReviewState(stateFile) : null
    const desktopHome = await realpath(resolve(values['desktop-home'] || state?.desktopHome || join(homedir(), '.dsh')))
    if (state && state.desktopHome !== desktopHome) {
      throw new Error('The existing review session belongs to a different desktop home')
    }
    const desktopExe = values['desktop-exe'] || state?.desktopExe
    if (values['desktop-review'] && !desktopExe) {
      throw new Error('The first --desktop-review call needs --desktop-exe <DeepSeek Harness.exe>')
    }
    const executable = desktopExe ? await realpath(resolve(desktopExe)) : null
    const result = await invoke({
      input, images, model, parent, dshSource, desktopHome, executable, state, mcpServers,
    })
    if (values['desktop-review'] && !state) {
      await writeFile(stateFile, JSON.stringify({
        desktopHome, desktopExe: executable, workspace: result.workspace, sessionId: result.sessionId,
      }, null, 2), { flag: 'wx', mode: 0o600 })
    }
    console.log(JSON.stringify({
      model: result.model, sessionId: result.sessionId, stopReason: result.stopReason,
      retainedInDesktop: values['desktop-review'] === true, text: result.text, toolCalls: result.toolCalls,
    }, null, 2))
  } finally {
    if (lock) {
      await lock.close()
      await unlink(lockFile)
    }
  }
}

async function invoke({ input, images, model, parent, dshSource, desktopHome, executable, state, mcpServers }) {
  const require = createRequire(join(dshSource, 'packages/credentials/credentials-local/package.json'))
  const { parse } = require('yaml')
  const desktopPatch = parse(await readFile(join(desktopHome, 'profiles/desktop/cordis.patch.yml'), 'utf8'))
  const provider = desktopPatch.find(entry => entry.id === 'llm-pi-ai')?.config?.providers?.[model.provider]
  const advertisedModel = provider?.models?.find(entry => entry.id === model.id)
  if (!advertisedModel) throw new Error(`Desktop profile does not configure ${model.provider}/${model.id}`)

  const temporary = await mkdtemp(join(parent, '.gemini-acp-'))
  try {
    const workspace = executable ? state?.workspace ?? await realpath(process.cwd()) : join(temporary, 'workspace')
    const reviewHome = executable ? desktopHome : join(temporary, 'home')
    if (!executable) await Promise.all([mkdir(workspace), mkdir(reviewHome)])
    const patch = join(temporary, 'bridge.patch.yml')
    const overlays = [
      { id: 'credentials', config: { path: join(desktopHome, '.credentials.yaml'), watch: false } },
      { id: 'llm-pi-ai', config: { providers: {
        [model.provider]: {
          ...provider,
          models: [images.length ? { ...advertisedModel, input: ['text', 'image'] } : advertisedModel],
        },
      } } },
    ]
    // ACP advertises image support during initialize, before set_config_option.
    if (images.length) overlays.push({ id: 'acp', config: { provider: model.provider, model: model.id } })
    await writeFile(patch, JSON.stringify(overlays), { mode: 0o600 })
    return await runAcp({
      input, images, model, patch, deployment: { dshSource, dshHome: reviewHome, workspace },
      launcher: executable ? desktopLauncher(executable) : undefined, resumeSessionId: state?.sessionId, mcpServers,
    })
  } finally {
    const actual = await realpath(temporary)
    if (dirname(actual) === parent && basename(actual).startsWith('.gemini-acp-')) {
      await rm(actual, { recursive: true, force: true, maxRetries: 5, retryDelay: 150 })
    }
  }
}

try {
  await run()
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
