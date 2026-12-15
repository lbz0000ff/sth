import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'

const requireMcp = createRequire('E:/something/deepseek-harness/packages/mcp/mcp-client/package.json')
const { McpServer } = requireMcp('@modelcontextprotocol/server')
const { serveStdio } = requireMcp('@modelcontextprotocol/server/stdio')
const { z } = requireMcp('zod')

const CODEX_HOME = process.env.CODEX_HOME || join(homedir(), '.codex')
const DEFAULT_CWD = 'E:\\something'

const PERMISSION_MODES = {
  'full-access': {
    approvalPolicy: 'never',
    sandbox: 'danger-full-access',
  },
  'auto-review': {
    approvalPolicy: 'on-request',
    approvalsReviewer: 'auto_review',
    sandbox: 'workspace-write',
  },
  'workspace-write': {
    approvalPolicy: 'never',
    sandbox: 'workspace-write',
  },
}

function resolveCodexExe() {
  if (process.env.CODEX_CLI_PATH && existsSync(process.env.CODEX_CLI_PATH)) {
    return process.env.CODEX_CLI_PATH
  }
  const configPath = join(CODEX_HOME, 'config.toml')
  if (existsSync(configPath)) {
    const content = readFileSync(configPath, 'utf8')
    const match = content.match(/^\s*CODEX_CLI_PATH\s*=\s*['"]([^'"]+)['"]/m)
    if (match?.[1] && existsSync(match[1])) return match[1]
  }
  const winApps = 'C:\\Program Files\\WindowsApps'
  try {
    const dirs = readdirSync(winApps)
      .filter(name => name.startsWith('OpenAI.Codex_'))
      .sort()
    for (let i = dirs.length - 1; i >= 0; i--) {
      const candidate = join(winApps, dirs[i], 'app', 'resources', 'codex.exe')
      if (existsSync(candidate)) return candidate
    }
  } catch {
    // WindowsApps directory listing can be restricted; fall back to PATH.
  }
  return 'codex'
}

function findRolloutPath(threadId) {
  const sessionsRoot = join(CODEX_HOME, 'sessions')
  if (!existsSync(sessionsRoot)) return null
  const stack = [sessionsRoot]
  while (stack.length > 0) {
    const dir = stack.pop()
    let entries
    try {
      entries = readdirSync(dir, { withFileTypes: true })
    } catch {
      continue
    }
    for (const entry of entries) {
      const full = join(dir, entry.name)
      if (entry.isDirectory()) {
        stack.push(full)
      } else if (entry.isFile() && entry.name.endsWith('.jsonl') && entry.name.includes(threadId)) {
        return full
      }
    }
  }
  return null
}

function extractItemText(item) {
  if (typeof item.text === 'string') return item.text
  if (Array.isArray(item.content)) {
    return item.content
      .map(part => (typeof part?.text === 'string' ? part.text : ''))
      .join('')
  }
  return ''
}

class CodexBridgeRuntime {
  constructor() {
    this.child = null
    this.rl = null
    this.nextId = 1
    this.pending = new Map()
    this.loadedThreads = new Set()
    this.jobs = new Map()
    this.activeJobByThread = new Map()
    this.connecting = null
    this.serverInfo = null
    this.codexExe = null
    this.stderrTail = []
  }

  async ensureConnected() {
    if (this.child && !this.child.killed && this.child.exitCode === null) {
      return this.serverInfo
    }
    if (this.connecting) return this.connecting
    this.connecting = this.#connect().finally(() => {
      this.connecting = null
    })
    return this.connecting
  }

  async #connect() {
    this.codexExe = resolveCodexExe()
    const child = spawn(this.codexExe, ['app-server', '--stdio'], {
      cwd: DEFAULT_CWD,
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
      env: {
        ...process.env,
        CODEX_HOME,
      },
    })

    this.child = child
    this.loadedThreads.clear()
    this.stderrTail = []

    child.stderr.on('data', chunk => {
      const lines = String(chunk).split(/\r?\n/).filter(Boolean)
      for (const line of lines) {
        this.stderrTail.push(line)
        if (this.stderrTail.length > 40) this.stderrTail.shift()
      }
    })

    const rl = createInterface({ input: child.stdout, crlfDelay: Infinity })
    this.rl = rl
    rl.on('line', line => {
      const trimmed = line.trim()
      if (!trimmed) return
      let msg
      try {
        msg = JSON.parse(trimmed)
      } catch {
        return
      }
      this.#onMessage(msg)
    })

    const onExit = (code, signal) => {
      const err = new Error(
        `codex app-server exited (code=${code}, signal=${signal}). Stderr: ${this.stderrTail.slice(-5).join(' | ')}`,
      )
      for (const [, waiter] of this.pending) waiter.reject(err)
      this.pending.clear()
      for (const [, job] of this.jobs) {
        if (job.status === 'running') {
          job.status = 'failed'
          job.error = err.message
          job.completedAt = Date.now()
          job.resolveDone()
        }
      }
      this.activeJobByThread.clear()
      this.loadedThreads.clear()
      if (this.child === child) this.child = null
    }

    child.once('error', err => onExit(-1, err.message))
    child.once('exit', onExit)

    const initResult = await this.request('initialize', {
      clientInfo: {
        name: 'dsh-codex-bridge',
        title: 'DSH Codex Bridge',
        version: '1.0.0',
      },
      capabilities: {
        experimentalApi: false,
        requestAttestation: false,
      },
    }, 20_000)
    this.notify('initialized', {})
    this.serverInfo = initResult
    return initResult
  }

  notify(method, params) {
    if (!this.child?.stdin?.writable) throw new Error('codex app-server stdin is not writable')
    this.child.stdin.write(JSON.stringify({ method, params }) + '\n')
  }

  request(method, params, timeoutMs = 30_000) {
    if (!this.child?.stdin?.writable) {
      return Promise.reject(new Error('codex app-server is not running'))
    }
    const id = this.nextId++
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id)
        reject(new Error(`codex app-server request '${method}' timed out after ${timeoutMs}ms`))
      }, timeoutMs)
      this.pending.set(id, {
        resolve: value => {
          clearTimeout(timer)
          resolve(value)
        },
        reject: err => {
          clearTimeout(timer)
          reject(err)
        },
      })
      this.child.stdin.write(JSON.stringify({ id, method, params }) + '\n')
    })
  }

  #reply(id, result) {
    if (this.child?.stdin?.writable) {
      this.child.stdin.write(JSON.stringify({ id, result }) + '\n')
    }
  }

  #replyError(id, code, message) {
    if (this.child?.stdin?.writable) {
      this.child.stdin.write(JSON.stringify({ id, error: { code, message } }) + '\n')
    }
  }

  #onMessage(msg) {
    if (msg.id !== undefined && typeof msg.method !== 'string') {
      const waiter = this.pending.get(msg.id)
      if (!waiter) return
      this.pending.delete(msg.id)
      if (msg.error) {
        waiter.reject(new Error(`${msg.error.message || 'JSON-RPC error'} (code ${msg.error.code})`))
      } else {
        waiter.resolve(msg.result)
      }
      return
    }

    if (msg.id !== undefined && typeof msg.method === 'string') {
      this.#handleServerRequest(msg.id, msg.method, msg.params ?? {})
      return
    }

    if (typeof msg.method === 'string') {
      this.#handleNotification(msg.method, msg.params ?? {})
    }
  }

  #handleServerRequest(id, method, params) {
    switch (method) {
      case 'item/commandExecution/requestApproval':
      case 'item/fileChange/requestApproval': {
        const decisions = Array.isArray(params.availableDecisions) ? params.availableDecisions : []
        const decision = decisions.includes('accept')
          ? 'accept'
          : decisions.includes('acceptForSession')
            ? 'acceptForSession'
            : decisions[0] ?? 'accept'
        this.#reply(id, { decision })
        return
      }
      case 'item/permissions/requestApproval': {
        this.#reply(id, { permissions: params.permissions ?? {}, scope: 'turn' })
        return
      }
      case 'item/tool/requestUserInput': {
        this.#reply(id, { answers: {} })
        return
      }
      case 'mcpServer/elicitation/request': {
        this.#reply(id, { action: 'decline', content: null, _meta: null })
        return
      }
      default: {
        this.#replyError(id, -32601, `Unsupported server request: ${method}`)
      }
    }
  }

  #findJob(threadId, turnId) {
    const active = this.activeJobByThread.get(threadId)
    if (!active) return null
    if (!active.turnId && turnId) active.turnId = turnId
    if (turnId && active.turnId && active.turnId !== turnId) return null
    return active
  }

  #handleNotification(method, params) {
    const threadId = typeof params.threadId === 'string' ? params.threadId : null
    if (!threadId) return

    if (method === 'turn/started') {
      const turnId = params.turn?.id
      const job = this.#findJob(threadId, turnId)
      if (job && turnId) job.turnId = turnId
      return
    }

    if (method === 'item/completed') {
      const job = this.#findJob(threadId, params.turnId)
      if (!job) return
      const item = params.item
      if (!item || typeof item !== 'object') return

      if (item.type === 'agentMessage' || item.type === 'AgentMessage') {
        const text = extractItemText(item)
        if (item.phase === 'final_answer') {
          job.finalAnswer = text
        } else if (item.phase === 'partial_answer') {
          job.partialAnswer = text
        } else if (item.phase === 'commentary') {
          if (text.trim()) {
            job.commentaryLog.push(text.trim().slice(0, 300))
            if (job.commentaryLog.length > 8) job.commentaryLog.shift()
          }
        } else {
          job.unphasedAnswer = text
        }
        return
      }

      if (item.type === 'commandExecution' || item.type === 'CommandExecution') {
        const cmd = Array.isArray(item.command) ? item.command.join(' ') : String(item.command ?? '')
        job.commandsRun.push({
          command: cmd.slice(0, 240),
          status: item.status ?? 'completed',
          exitCode: item.exitCode ?? item.exit_code ?? null,
        })
        if (job.commandsRun.length > 25) job.commandsRun.shift()
        return
      }

      if (item.type === 'fileChange' || item.type === 'FileChange') {
        const paths = Array.isArray(item.changes)
          ? item.changes.map(c => c?.path || c?.file || JSON.stringify(c).slice(0, 120))
          : [item.path || 'fileChange']
        for (const p of paths) {
          if (p && !job.filesChanged.includes(p)) job.filesChanged.push(p)
        }
        return
      }
      return
    }

    if (method === 'turn/completed') {
      const turn = params.turn ?? {}
      const job = this.#findJob(threadId, turn.id)
      if (!job) return
      job.status = turn.status || 'completed'
      if (turn.status === 'failed' && turn.error) {
        job.error = typeof turn.error === 'string' ? turn.error : JSON.stringify(turn.error)
      }
      job.completedAt = Date.now()
      if (this.activeJobByThread.get(threadId) === job) {
        this.activeJobByThread.delete(threadId)
      }
      job.resolveDone()
    }
  }

  async startThread({ cwd = DEFAULT_CWD, permissionMode = 'full-access', model }) {
    await this.ensureConnected()
    const perm = PERMISSION_MODES[permissionMode] ?? PERMISSION_MODES['full-access']
    const res = await this.request('thread/start', {
      cwd,
      ephemeral: false,
      ...(model ? { model } : {}),
      ...perm,
    }, 30_000)
    const thread = res?.thread
    if (!thread?.id) throw new Error(`thread/start returned no thread.id: ${JSON.stringify(res)}`)
    this.loadedThreads.add(thread.id)
    return {
      threadId: thread.id,
      ephemeral: Boolean(thread.ephemeral),
      cwd: thread.cwd ?? cwd,
      rolloutPath: thread.path ?? findRolloutPath(thread.id),
    }
  }

  async ensureThreadLoaded(threadId, permissionMode = 'full-access', cwd = DEFAULT_CWD) {
    await this.ensureConnected()
    if (this.loadedThreads.has(threadId)) return
    const perm = PERMISSION_MODES[permissionMode] ?? PERMISSION_MODES['full-access']
    await this.request('thread/resume', {
      threadId,
      cwd,
      ...perm,
    }, 30_000)
    this.loadedThreads.add(threadId)
  }

  async dispatchTurn({ threadId, prompt, wait = true, timeoutSec = 480 }) {
    await this.ensureConnected()
    const existing = this.activeJobByThread.get(threadId)
    if (existing && existing.status === 'running') {
      throw new Error(`Thread ${threadId} already has a running turn (jobId=${existing.jobId})`)
    }

    let resolveDone
    const donePromise = new Promise(resolve => {
      resolveDone = resolve
    })

    const job = {
      jobId: randomUUID(),
      threadId,
      turnId: null,
      status: 'running',
      startedAt: Date.now(),
      completedAt: null,
      finalAnswer: null,
      partialAnswer: null,
      unphasedAnswer: null,
      commentaryLog: [],
      commandsRun: [],
      filesChanged: [],
      error: null,
      donePromise,
      resolveDone,
    }

    this.jobs.set(job.jobId, job)
    this.activeJobByThread.set(threadId, job)

    try {
      const res = await this.request('turn/start', {
        threadId,
        input: [{ type: 'text', text: prompt, text_elements: [] }],
      }, 30_000)
      if (res?.turn?.id) job.turnId = res.turn.id
    } catch (err) {
      job.status = 'failed'
      job.error = err.message
      job.completedAt = Date.now()
      this.activeJobByThread.delete(threadId)
      job.resolveDone()
      throw err
    }

    if (!wait) {
      return this.formatJob(job)
    }
    return this.waitForJob(job.jobId, timeoutSec)
  }

  async waitForJob(jobId, timeoutSec = 480, interrupt = false) {
    const job = this.jobs.get(jobId)
    if (!job) throw new Error(`Unknown job_id: ${jobId}`)

    if (interrupt && job.status === 'running' && job.turnId) {
      await this.request('turn/interrupt', {
        threadId: job.threadId,
        turnId: job.turnId,
      }, 10_000).catch(() => {})
    }

    if (job.status === 'running' && timeoutSec > 0) {
      await Promise.race([
        job.donePromise,
        new Promise(resolve => setTimeout(resolve, timeoutSec * 1000)),
      ])
    }
    return this.formatJob(job)
  }

  formatJob(job) {
    const answer = job.finalAnswer ?? job.partialAnswer ?? job.unphasedAnswer ?? null
    const now = job.completedAt ?? Date.now()
    const rolloutPath = findRolloutPath(job.threadId)
    if (job.status === 'running') {
      return {
        status: 'running',
        jobId: job.jobId,
        threadId: job.threadId,
        turnId: job.turnId,
        elapsedMs: now - job.startedAt,
        rolloutPath,
        latestCommentary: job.commentaryLog.slice(-3),
        commandsRun: job.commandsRun.slice(-10),
        filesChanged: job.filesChanged,
        hint: 'Still running in Codex app-server. Call wait_job with job_id to keep waiting.',
      }
    }
    return {
      status: job.status,
      jobId: job.jobId,
      threadId: job.threadId,
      turnId: job.turnId,
      durationMs: now - job.startedAt,
      rolloutPath,
      answer,
      latestCommentary: job.commentaryLog.slice(-3),
      commandsRun: job.commandsRun,
      filesChanged: job.filesChanged,
      ...(job.error ? { error: job.error } : {}),
    }
  }
}

const runtime = new CodexBridgeRuntime()
const toContent = value => ({
  content: [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value, null, 2) }],
})
const toError = err => ({
  content: [{ type: 'text', text: err instanceof Error ? err.message : String(err) }],
  isError: true,
})

serveStdio(() => {
  const server = new McpServer({ name: 'codex-bridge', version: '1.0.0' })

  server.registerTool('ping', {
    description: 'Initialize and verify stdio connection to the local Codex app-server.',
    inputSchema: z.object({}),
  }, async () => {
    try {
      const info = await runtime.ensureConnected()
      return toContent({
        ok: true,
        codexExe: runtime.codexExe,
        codexHome: CODEX_HOME,
        defaultCwd: DEFAULT_CWD,
        serverInfo: info,
      })
    } catch (err) {
      return toError(err)
    }
  })

  server.registerTool('start_thread', {
    description: 'Create a brand-new persistent (non-ephemeral) Codex conversation in a project workspace (defaults to E:\\something = personal agent project, visible in Codex Desktop) and optionally submit its first task turn.',
    inputSchema: z.object({
      prompt: z.string().optional().describe('Initial task prompt for this new conversation. Omit to only create the thread.'),
      cwd: z.string().default(DEFAULT_CWD).describe('Workspace directory for the thread (defaults to E:\\something).'),
      permission_mode: z.enum(['full-access', 'auto-review', 'workspace-write']).default('full-access'),
      model: z.string().optional().describe('Optional model override; omit to use Codex configured default.'),
      wait: z.boolean().default(true).describe('Wait for turn completion before returning.'),
      timeout_sec: z.number().min(5).max(840).default(480).describe('Max seconds to wait in this call; turn continues in background if exceeded.'),
    }),
  }, async ({ prompt, cwd, permission_mode, model, wait, timeout_sec }) => {
    try {
      const created = await runtime.startThread({ cwd, permissionMode: permission_mode, model })
      if (!prompt || !prompt.trim()) {
        return toContent(created)
      }
      const turnResult = await runtime.dispatchTurn({
        threadId: created.threadId,
        prompt,
        wait,
        timeoutSec: timeout_sec,
      })
      return toContent({ ...created, ...turnResult })
    } catch (err) {
      return toError(err)
    }
  })

  server.registerTool('send_turn', {
    description: 'Send a follow-up prompt, review feedback, or next step into an existing Codex conversation by thread_id.',
    inputSchema: z.object({
      thread_id: z.string().min(1).describe('Existing Codex thread UUID.'),
      prompt: z.string().min(1).describe('Follow-up message or task instructions.'),
      cwd: z.string().default(DEFAULT_CWD),
      permission_mode: z.enum(['full-access', 'auto-review', 'workspace-write']).default('full-access'),
      wait: z.boolean().default(true),
      timeout_sec: z.number().min(5).max(840).default(480),
    }),
  }, async ({ thread_id, prompt, cwd, permission_mode, wait, timeout_sec }) => {
    try {
      await runtime.ensureThreadLoaded(thread_id, permission_mode, cwd)
      const turnResult = await runtime.dispatchTurn({
        threadId: thread_id,
        prompt,
        wait,
        timeoutSec: timeout_sec,
      })
      return toContent(turnResult)
    } catch (err) {
      return toError(err)
    }
  })

  server.registerTool('wait_job', {
    description: 'Wait on, poll, or interrupt an in-flight Codex turn started by start_thread or send_turn.',
    inputSchema: z.object({
      job_id: z.string().min(1),
      timeout_sec: z.number().min(0).max(840).default(300),
      interrupt: z.boolean().default(false).describe('If true, request turn/interrupt on the running turn.'),
    }),
  }, async ({ job_id, timeout_sec, interrupt }) => {
    try {
      return toContent(await runtime.waitForJob(job_id, timeout_sec, interrupt))
    } catch (err) {
      return toError(err)
    }
  })

  server.registerTool('read_thread_log', {
    description: 'Read persisted user/assistant messages and completion status from the local ~/.codex/sessions rollout JSONL file for a thread_id.',
    inputSchema: z.object({
      thread_id: z.string().min(1),
      max_messages: z.number().min(1).max(50).default(12),
    }),
  }, async ({ thread_id, max_messages }) => {
    try {
      const path = findRolloutPath(thread_id)
      if (!path) return toError(`No rollout JSONL file found for thread ${thread_id}`)
      const raw = await readFile(path, 'utf8')
      const lines = raw.split(/\r?\n/).filter(Boolean)
      const messages = []
      let lastComplete = null
      for (const line of lines) {
        let row
        try {
          row = JSON.parse(line)
        } catch {
          continue
        }
        if (row.type === 'event_msg' && row.payload?.type === 'item_completed') {
          const item = row.payload.item
          if (item?.type === 'UserMessage' || item?.type === 'AgentMessage') {
            messages.push({
              time: row.timestamp,
              role: item.type === 'UserMessage' ? 'user' : 'assistant',
              phase: item.phase ?? null,
              text: extractItemText(item).slice(0, 4000),
            })
          }
        } else if (row.type === 'event_msg' && row.payload?.type === 'task_complete') {
          lastComplete = {
            time: row.timestamp,
            turnId: row.payload.turn_id,
            durationMs: row.payload.duration_ms,
          }
        }
      }
      return toContent({
        threadId: thread_id,
        rolloutPath: path,
        totalLines: lines.length,
        lastComplete,
        recentMessages: messages.slice(-max_messages),
      })
    } catch (err) {
      return toError(err)
    }
  })

  return server
})
