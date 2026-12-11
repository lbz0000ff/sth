import { randomUUID } from 'node:crypto'
import { isAbsolute, join } from 'node:path'
import { fromHost } from './runtime.mjs'
import { registerTopics } from './topics.mjs'

const [{ Service }, { defineDomain, domainTable }, { z }, { resolveDshHome }] = await Promise.all([
  fromHost('@deepseek-ai/cordis'),
  fromHost('@deepseek-ai/dsh-storage-domain'),
  fromHost('zod'),
  fromHost('@deepseek-ai/dsh-home-paths'),
])

const TITLE = '个人 Agent 主对话'
const NOTICE_SOURCE = 'personal-task'
const TERMINAL = new Set(['completed', 'failed', 'cancelled', 'interrupted'])
const taskSchema = z.object({
  id: z.string().uuid(),
  caller: z.string(),
  requestKey: z.string(),
  label: z.string(),
  prompt: z.string(),
  state: z.enum(['starting', 'running', 'cancelling', 'completed', 'failed', 'cancelled', 'interrupted']),
  attempt: z.number().int().positive(),
  childSessionId: z.string().uuid(),
  noticeId: z.string().uuid(),
  result: z.string().optional(),
  detail: z.string().optional(),
  updatedAt: z.string(),
})
const domainSpec = defineDomain({
  name: 'personal_agent',
  version: 1,
  global: {
    schema: z.object({ mainSessionId: z.string().uuid().nullable(), ready: z.boolean() }),
    initial: { mainSessionId: null, ready: false },
  },
  tables: { tasks: domainTable(taskSchema) },
})

export default class PersonalTasks extends Service {
  static inject = [
    'sessionController', 'storageDomain', 'sessions', 'sessionPersistence',
    'sessionProjections', 'workspaceRegistry', 'subagents',
  ]

  #active = new Map()
  #pending = new Map()
  #closing = false
  #main

  constructor(ctx) {
    super(ctx, 'personalTasks')
    if (!process.env.DSH_HOME || !isAbsolute(process.env.DSH_HOME)) {
      throw new Error('Personal Agent requires an explicitly configured absolute DSH_HOME')
    }
    const home = resolveDshHome()
    const workspace = process.env.DSH_PERSONAL_WORKSPACE
    if (!workspace || !isAbsolute(workspace)) {
      throw new Error('Personal Agent requires an absolute DSH_PERSONAL_WORKSPACE')
    }
    this.workspace = workspace
    this.topicCatalog = join(home, 'personal-topics.json')
    this.log = ctx.logger('personal-tasks')
    // Cordis accesses services through caller-tracking proxies. Keep the
    // actual service instance as the receiver of methods using private fields.
    this.list = this.list.bind(this)
    this.start = this.start.bind(this)
    this.cancel = this.cancel.bind(this)
    this.pendingNotices = this.pendingNotices.bind(this)
    this.recallTopic = this.recallTopic.bind(this)
  }

  async [Service.init]() {
    let startup
    this.domain = await this.ctx.storageDomain.open(domainSpec)
    this.tasks = this.domain.table('tasks')
    this.ctx.effect(() => async () => {
      this.#closing = true
      clearTimeout(startup)
      for (const entry of this.#active.values()) entry.controller.abort()
      await Promise.allSettled([...this.#pending.values()])
      await Promise.allSettled([...this.#active.values()].map(entry => entry.done))
      if (this.#main) await Promise.allSettled([this.#main])
      await this.domain.close()
    })

    for (const [, task] of this.tasks.entries()) {
      if (!TERMINAL.has(task.state)) {
        await this.#write({
          ...task,
          state: 'interrupted',
          detail: 'The previous host exited before the outcome was recorded. Check the worker session before retrying.',
        })
      }
    }
    this.receipts = await this.ctx.sessionProjections.register({
      key: 'personalTaskReceipts',
      stateVersion: 1,
      stateSchema: z.record(z.string(), z.literal(true)),
      init: () => ({}),
      apply: (state, event) => {
        if (event.type !== 'user/message' || event.data.source.kind !== NOTICE_SOURCE) return state
        return { ...state, [event.data.id]: true }
      },
    })
    this.recallManualTopic = await registerTopics(this.ctx, this.topicCatalog)
    // The preset's tool plugin depends on this service. Resolve the fixed
    // session after publishing it so activation cannot wait on itself.
    startup = setTimeout(() => {
      void this.ensureMain().catch(error => this.log.error('Main session: %s', error.message))
    }, 0)
  }

  ensureMain() {
    this.#main ??= this.#openMain().catch(error => {
      this.#main = undefined
      throw error
    })
    return this.#main
  }

  async #openMain() {
    const previous = this.domain.global.get()
    const sessionId = previous.mainSessionId ?? randomUUID()
    if (!previous.mainSessionId) await this.domain.global.set({ mainSessionId: sessionId, ready: false })
    const known = await this.ctx.sessionPersistence.stat(sessionId)
    if (this.ctx.workspaceRegistry.archivedSessionIds.includes(sessionId) || (previous.ready && !known)) {
      throw new Error(`Pinned personal session ${sessionId} is archived or missing`)
    }
    if (!known) {
      const workspace = await this.ctx.workspaceRegistry.create(this.workspace)
      const created = await this.ctx.sessionController.create({ sessionId, workspaceId: workspace.id, agentPreset: 'personal' })
      if (created.sessionId !== sessionId) throw new Error('DSH did not claim the reserved personal session ID')
    }
    if (!previous.ready) {
      const resolved = await this.ctx.sessionController.resolveAgent(sessionId)
      if ('error' in resolved) throw resolved.error
      await this.ctx.sessionController.rename({ sessionId, title: TITLE })
      if (!await this.ctx.sessions.flush(resolved.agent.session)) throw new Error('Personal session was not flushed')
      await this.ctx.workspaceRegistry.pinSession(sessionId)
      await this.domain.global.set({ mainSessionId: sessionId, ready: true })
    }
    this.log.info('Personal main session: %s', sessionId)
    return sessionId
  }

  isMain(agent) {
    return agent?.id === this.domain.global.get().mainSessionId
  }

  list(agent, id) {
    this.#checkCaller(agent)
    if (id) return this.#public(this.#ownedTask(agent, id))
    return [...this.tasks.entries()].map(([, task]) => task)
      .filter(task => task.caller === agent.id)
      .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt))
      .slice(0, 12)
      .map(task => this.#public(task, false))
  }

  start(agent, { task, label, requestKey }) {
    this.#checkCaller(agent)
    const key = JSON.stringify([agent.id, requestKey])
    const pending = this.#pending.get(key)
    if (pending) return pending
    const existing = [...this.tasks.entries()].find(([, row]) => row.caller === agent.id && row.requestKey === requestKey)?.[1]
    if (existing) {
      if (existing.prompt !== task || existing.label !== label) throw new Error('Request key was already used for a different task')
      return Promise.resolve(this.#public(existing))
    }
    const operation = this.#launch(agent, {
      id: randomUUID(), caller: agent.id, requestKey, label, prompt: task,
      state: 'starting', attempt: 1, childSessionId: randomUUID(), noticeId: randomUUID(),
    }).finally(() => this.#pending.delete(key))
    this.#pending.set(key, operation)
    return operation
  }

  async #launch(agent, task) {
    await this.#write(task)
    const controller = new AbortController()
    const entry = { controller, done: undefined }
    this.#active.set(task.id, entry)
    entry.done = this.#runWorker(agent, task, entry).catch(error => {
      this.log.error('Task %s could not record its outcome: %s', task.id, error.message)
    }).finally(() => this.#active.delete(task.id))
    return this.#public(this.tasks.get(task.id))
  }

  async #runWorker(agent, task, entry) {
    let activation
    try {
      if (this.#closing) throw new Error('Personal Agent host is shutting down')
      activation = await this.ctx.subagents.startActivation({
        provider: 'spawn', parent: agent, agentPreset: 'personal-worker', cwd: this.workspace,
        label: task.label, prompt: [{ type: 'text', text: task.prompt }], delivery: 'caller',
        childId: task.childSessionId, signal: entry.controller.signal,
        maxDepth: 1,
      })
      entry.activation = activation
      if (entry.controller.signal.aborted) await activation.dispose()
      else await this.#write({ ...task, state: 'running' })
      const result = await activation.result
      const text = result.output.filter(item => item.type === 'text').map(item => item.text).join('\n').trim()
      const state = this.#closing ? 'interrupted'
        : entry.controller.signal.aborted ? 'cancelled'
        : result.stopReason === 'completed' && text ? 'completed' : 'failed'
      await this.#write({
        ...task, state,
        ...(text && state === 'completed' ? { result: text.slice(0, 6000) } : {}),
        ...(state === 'completed' ? {} : { detail: result.diagnostic ?? result.stopReason }),
      })
    } catch (error) {
      if (activation) await activation.dispose().catch(() => undefined)
      const state = this.#closing ? 'interrupted' : entry.controller.signal.aborted ? 'cancelled' : 'failed'
      await this.#write({ ...task, state, detail: error.message })
    }
  }

  async cancel(agent, id) {
    this.#checkCaller(agent)
    const task = this.#ownedTask(agent, id)
    if (TERMINAL.has(task.state)) return this.#public(task)
    const entry = this.#active.get(id)
    if (!entry) return this.#public(task)
    entry.controller.abort()
    if (entry.activation) await entry.activation.dispose()
    await entry.done
    return this.#public(this.#ownedTask(agent, id))
  }

  pendingNotices(agent) {
    if (!this.isMain(agent)) return []
    const receipts = this.receipts.stateOf(agent.session)
    return [...this.tasks.entries()].map(([, task]) => task)
      .filter(task => task.caller === agent.id && TERMINAL.has(task.state) && !receipts[task.noticeId])
      .slice(0, 3)
  }

  recallTopic(agent, messages, signal) {
    if (!this.isMain(agent)) return null
    return this.recallManualTopic(agent.session, messages, signal)
  }

  #write(task) {
    return this.tasks.put(task.id, { ...task, updatedAt: new Date().toISOString() })
  }

  #checkCaller(agent) {
    if (!this.isMain(agent)) throw new Error('Tasks can only be managed from the pinned Personal Agent conversation')
  }

  #ownedTask(agent, id) {
    const task = this.tasks.get(id)
    if (!task || task.caller !== agent.id) throw new Error(`Personal task ${id} was not found`)
    return task
  }

  #public(task, includeResult = true) {
    return {
      id: task.id, label: task.label, state: task.state, attempt: task.attempt,
      childSessionId: task.childSessionId, updatedAt: task.updatedAt,
      ...(task.detail ? { detail: task.detail } : {}),
      ...(includeResult && task.result ? { result: task.result } : {}),
    }
  }
}

export { NOTICE_SOURCE }
