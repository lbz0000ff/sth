import { manageSchedule } from './schedules.mjs'
import { searchHistory } from './history.mjs'
import { randomUUID } from 'node:crypto'
import { isAbsolute, join } from 'node:path'
import { fromHost } from './runtime.mjs'
import { PersonalApi } from './api.mjs'
import { registerTopics, createCatalog } from './topics.mjs'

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
  resumedAt: z.string().optional(),
  childSessionId: z.string().uuid(),
  noticeId: z.string().uuid(),
  result: z.string().optional(),
  truncated: z.boolean().optional(),
  detail: z.string().optional(),
  updatedAt: z.string(),
  createdAt: z.string().optional(),
  originTurn: z.number().int().optional(),
  originSeq: z.number().int().optional(),
  toolCallId: z.string().optional(),
  userSeenAt: z.string().optional(),
  additions: z.array(z.object({key:z.string(), text:z.string(), messageId:z.string(), at:z.string()})).optional(),
  previousResult: z.string().optional(),
})
const draftSchema = z.strictObject({
  id: z.string().uuid(), turn: z.number().int(), seq: z.number().int(),
  alias: z.string().trim().min(3).max(96).regex(/^[^，,\n]+$/),
  decision: z.string().trim().min(1).max(600),
  nextStep: z.string().trim().max(400).optional(),
  openQuestion: z.string().trim().max(400).optional(),
})
const domainSpec = defineDomain({
  name: 'personal_agent',
  version: 1,
  global: {
    schema: z.object({ mainSessionId: z.string().uuid().nullable(), ready: z.boolean(), scheduleIds: z.array(z.string()).optional(), drafts: z.array(draftSchema).max(12).optional() }),
    initial: { mainSessionId: null, ready: false },
  },
  tables: { tasks: domainTable(taskSchema) },
})

export default class PersonalTasks extends Service {
  static inject = [
    'agents', 'sessionController', 'storageDomain', 'sessions', 'sessionPersistence',
    'sessionProjections', 'workspaceRegistry', 'subagents',
  ]

  #active = new Map()
  #updates = new Map()
  #pending = new Map()
  #closing = false
  #main
  #listeners = new Set()
  #toolCalls = new Map()
  #turnProgress = null
  #revision = 0
  #settingsQueue = Promise.resolve()
  #legacyOrigins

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
    this.catalog = createCatalog(this.topicCatalog)
    this.ensureMain = this.ensureMain.bind(this)
    this.schedule = this.schedule.bind(this)
    this.propose = this.propose.bind(this)
    this.perform = this.perform.bind(this)
    this.watch = this.watch.bind(this)
    this.list = this.list.bind(this)
    this.start = this.start.bind(this)
    this.followup = this.followup.bind(this)
    this.isTaskSettlement = this.isTaskSettlement.bind(this)
    this.activeOrigins = this.activeOrigins.bind(this)
    this.cancel = this.cancel.bind(this)
    this.pendingNotices = this.pendingNotices.bind(this)
    this.recallTopic = this.recallTopic.bind(this)
  }

  async [Service.init]() {
    let startup
    this.domain = await this.ctx.storageDomain.open(domainSpec)
    this.tasks = this.domain.table('tasks')
    // The UI needs only safe activity counts and tool names, never a path, query or tool argument.
    this.ctx.on('session/event', (session, event) => {
      if (!['turn/start', 'step/start', 'tool/call', 'tool/result', 'turn/end'].includes(event.type) ||
          this.#closing || session.id !== this.domain.global.get().mainSessionId) return
      let changed = false
      if (event.type === 'turn/start') {
        this.#toolCalls.clear()
        this.#turnProgress = { startedAt: event.time ?? Date.now(), steps: 0, completedTools: 0, recentTools: [] }
        changed = true
      } else if (event.type === 'step/start') {
        this.#turnProgress ??= { startedAt: event.time ?? Date.now(), steps: 0, completedTools: 0, recentTools: [] }
        this.#turnProgress = { ...this.#turnProgress, steps: this.#turnProgress.steps + 1 }
        changed = true
      } else if (event.type === 'tool/call') {
        this.#toolCalls.set(event.data.callId, event.data.name)
        this.#turnProgress ??= { startedAt: event.time ?? Date.now(), steps: 1, completedTools: 0, recentTools: [] }
        const recentTools = [...this.#turnProgress.recentTools, event.data.name].slice(-4)
        this.#turnProgress = { ...this.#turnProgress, recentTools, toolError: false }
        changed = true
      } else if (event.type === 'tool/result') {
        this.#toolCalls.delete(event.data.message.toolCallId)
        if (this.#turnProgress) {
          this.#turnProgress = { ...this.#turnProgress, toolError: Boolean(event.data.message.isError), completedTools: this.#turnProgress.completedTools + 1 }
        }
        changed = true
      } else if (event.type === 'turn/end') {
        this.#toolCalls.clear()
        this.#turnProgress = null
        changed = true
      }
      if (changed) this.#publish()
    })
    this.ctx.on('schedule/changed', () => {
      if (!this.#closing) this.#publish()
    })
    this.ctx.effect(() => async () => {
      this.#closing = true
      this.#publish()
      clearTimeout(startup)
      for (const entry of this.#active.values()) entry.controller.abort()
      await Promise.allSettled([...this.#pending.values()].map(item => item.operation))
      await Promise.allSettled(this.#updates.values())
      await Promise.allSettled([...this.#active.values()].map(entry => entry.done))
      if (this.#main) await Promise.allSettled([this.#main])
      await this.#settingsQueue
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
    this.ctx.plugin(PersonalApi)
  }

  ensureMain() {
    this.#main ??= this.#openMain().finally(() => { this.#main = undefined })
    return this.#main
  }

  async #openMain() {
    const previous = this.domain.global.get()
    const sessionId = previous.mainSessionId ?? randomUUID()
    if (!previous.mainSessionId) await this.domain.global.set({ mainSessionId: sessionId, ready: false })
    const known = await this.ctx.sessionPersistence.stat(sessionId)
    if (previous.ready && !known) throw new Error('Pinned history is missing. Restore the session backup before continuing.')
    if (known && this.ctx.workspaceRegistry.archivedSessionIds.includes(sessionId)) {
      await this.ctx.workspaceRegistry.unarchiveSession(sessionId)
    }
    if (known && previous.ready && !this.ctx.workspaceRegistry.pinnedSessionIds.includes(sessionId)) {
      await this.ctx.workspaceRegistry.pinSession(sessionId)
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

  activeOrigins(agent) {
    this.#checkCaller(agent)
    return [...this.tasks.entries()].map(([,row])=>row)
      .filter(row=>row.caller===agent.id && !TERMINAL.has(row.state))
      .map(row=>row.originSeq)
  }

  isTaskSettlement(agent,message) {
    const source=message.source
    if(source?.kind!=='subagent-settled' || !this.isMain(agent))return false
    return [...this.tasks.entries()].some(([,row])=>row.caller===agent.id && row.childSessionId===source.senderSessionId)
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

  start(agent, { task, label, requestKey, callId }) {
    this.#checkCaller(agent)
    const key = JSON.stringify([agent.id, requestKey])
    const pending = this.#pending.get(key)
    if (pending) {
      if (pending.prompt !== task || pending.label !== label) throw new Error('Request key was already used for a different task')
      return pending.operation
    }
    const existing = [...this.tasks.entries()].find(([, row]) => row.caller === agent.id && row.requestKey === requestKey)?.[1]
    if (existing) {
      if (existing.prompt !== task || existing.label !== label) throw new Error('Request key was already used for a different task')
      return Promise.resolve(this.#public(existing))
    }
    const boundary = this.ctx.agents.turnBoundaryOf(agent.session)
    const operation = this.#launch(agent, {
      id: randomUUID(), caller: agent.id, requestKey, label, prompt: task,
      createdAt: new Date().toISOString(), toolCallId: callId,
      originTurn: boundary.lastTurn, originSeq: boundary.openTurnStartSeq ?? agent.session.seq,
      state: 'starting', attempt: 1, childSessionId: randomUUID(), noticeId: randomUUID(),
    }).finally(() => this.#pending.delete(key))
    this.#pending.set(key, { operation, prompt: task, label })
    return operation
  }

  async #launch(agent, task) {
    await this.#write(task)
    const controller = new AbortController()
    const entry = { controller, done: undefined }
    this.#active.set(task.id, entry)
    entry.done = this.#runWorker(agent, task, entry).catch(error => {
      this.log.error('Task %s could not record its outcome: %s', task.id, error.message)
    }).finally(() => { if(this.#active.get(task.id)===entry) this.#active.delete(task.id) })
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
      await this.#settle(task.id,entry,result)
    } catch (error) {
      if (activation) await activation.dispose().catch(() => undefined)
      await this.#settle(task.id,entry,{stopReason:'error',diagnostic:error.message})
    }
  }

  // Serialize admission and settlement, never the long-running model turn.
  #update(id,fn) {
    const op=(this.#updates.get(id)??Promise.resolve()).catch(()=>{}).then(fn)
    this.#updates.set(id,op)
    const clear=()=>{if(this.#updates.get(id)===op)this.#updates.delete(id)}
    op.then(clear,clear)
    return op
  }

  #settle(id,entry,result) {
    return this.#update(id,async()=>{
      if(this.#active.get(id)!==entry)return
      const text=(result.output??[]).filter(b=>b.type==='text').map(b=>b.text).join('\n').trim()
      const state=this.#closing?'interrupted':entry.controller.signal.aborted?'cancelled':
        result.stopReason==='completed' && text?'completed':'failed'
      await this.#write({...this.tasks.get(id),state,
        ...(state==='completed'?{result:text.slice(0,6000),truncated:text.length>6000}:
          {detail:result.diagnostic??result.stopReason})})
    })
  }

  followup(agent,id,text,key,signal) {
    this.#checkCaller(agent)
    if(!text?.trim() || text.length>12000 || !key?.trim() || key.length>200) throw Error('Invalid follow-up or request key')
    return this.#update(id,async()=>{
      const row=this.#ownedTask(agent,id)
      const prior=row.additions?.find(a=>a.key===key)
      if(prior){
        if(prior.text!==text)throw Error('Follow-up key already used with different instructions')
        return this.#public(row)
      }
      const old=this.#active.get(id)
      if(this.#closing || !['running','completed','interrupted','failed'].includes(row.state) ||
        (row.state==='running' && (!old || old.controller.signal.aborted))) throw Error('Task cannot currently accept follow-ups')
      const child=row.childSessionId
      const controller=new AbortController()
      const entry={controller}
      const end=Promise.withResolvers()
      // sendMessage may cross a finishing activation and publish a new run.
      const started=this.ctx.on('subagent/start',info=>{
        if(info.id===child && info.parentSessionId===agent.id)entry.runId=info.runId
      })
      const ended=this.ctx.on('subagent/end',info=>{
        if(info.id===child && info.runId===entry.runId)end.resolve(info)
      })
      let messageId
      try {
        messageId=await this.ctx.subagents.sendMessage(agent,child,[{type:'text',text}],{signal})
      } catch(error) { ended(); throw error }
      finally { started() }
      const additions=[...row.additions??[],{key,text,messageId,at:new Date().toISOString()}]
      if(entry.runId){
        this.#active.set(id,entry)
        // interrupt() parks unclaimed inputs. Explicit task cancellation must
        // discard them too, otherwise the resumed activation never settles.
        const target=this.ctx.agents.get(child)
        controller.signal.addEventListener('abort',()=>{
          if(target && this.ctx.agents.get(child)===target) target.cancel({kind:'parent'},{keepInbox:false})
        },{once:true})
        entry.done=end.promise.then(info=>this.#settle(id,entry,{stopReason:info.stopReason,output:info.lastAssistantMessage}))
          .catch(error=>this.log.error('Worker continuation failed: %s',error.message))
          .finally(()=>{ended();if(this.#active.get(id)===entry)this.#active.delete(id)})
        if(this.#closing)controller.abort()
      } else ended()
      await this.#write({...row,additions,...(entry.runId?{
        state:'running',attempt:row.attempt+1,resumedAt:additions.at(-1).at,noticeId:randomUUID(),userSeenAt:undefined,
        previousResult:row.result??row.previousResult,result:undefined,truncated:undefined,detail:undefined
      }:{})})
      return this.#public(this.tasks.get(id))
    })
  }

  async cancel(agent, id) {
    this.#checkCaller(agent)
    await this.#updates.get(id)?.catch(()=>{})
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
      .filter(task => task.caller === agent.id && TERMINAL.has(task.state) && !task.userSeenAt && !receipts[task.noticeId])
      .slice(0, 3)
  }

  async recallTopic(agent, messages, signal) {
    if (!this.isMain(agent)) return null
    const startedAt = this.#turnProgress?.startedAt
    const topics = await this.recallManualTopic(agent.session, messages, signal)
    if (topics.length && startedAt && this.#turnProgress?.startedAt === startedAt) {
      this.#turnProgress.recalled = true
      this.#publish()
    }
    return topics
  }

  async #write(task) {
    await this.tasks.put(task.id, { ...task, updatedAt: new Date().toISOString() })
    this.#publish()
  }

  #publish() {
    this.#revision++
    for (const wake of this.#listeners) wake()
  }

  #serializeSettings(fn) {
    const result = this.#settingsQueue.then(fn)
    this.#settingsQueue = result.catch(() => {})
    return result
  }

  schedule(api, name, args, {agent,signal}) {
    this.#checkCaller(agent)
    return this.#serializeSettings(async () => {
      const state = this.domain.global.get()
      const out = await manageSchedule({
        api, signal, sessionId:agent.id, owned:state.scheduleIds ?? [],
        save:scheduleIds => this.domain.global.set({...state,scheduleIds}),
      },name,args)
      this.#publish()
      return out
    })
  }

  propose(agent, { alias, decision, open_question, next_step }) {
    this.#checkCaller(agent)
    const { lastTurn, openTurnStartSeq } = this.ctx.agents.turnBoundaryOf(agent.session)
    const draft = draftSchema.parse({
      id: randomUUID(), turn: lastTurn, seq: openTurnStartSeq ?? agent.session.seq,
      alias, decision,
      ...(open_question ? { openQuestion: open_question } : {}),
      ...(next_step ? { nextStep: next_step } : {}),
    })
    return this.#serializeSettings(async () => {
      const state = this.domain.global.get()
      const drafts = state.drafts ?? []
      if (drafts.some(item => item.alias === draft.alias && item.decision === draft.decision &&
          item.openQuestion === draft.openQuestion && item.nextStep === draft.nextStep)) return
      if (drafts.length >= 12) throw Error('Please review existing topic drafts first.')
      await this.domain.global.set({ ...state, drafts: [draft, ...drafts] })
      this.#publish()
    })
  }

  async #editTopics(request) {
    const state = this.domain.global.get()
    const drafts = state.drafts ?? []
    const draftId = request.action === 'dismiss' ? request.id : request.draftId
    if (draftId && !drafts.some(item => item.id === draftId)) return { error: 'conflict' }
    const result = await this.catalog(request.action === 'dismiss' ? { action: 'topics' } : request)
    if (result.error) return result
    if (!draftId) return { ...result, drafts }
    const remaining = drafts.filter(item => item.id !== draftId)
    await this.domain.global.set({ ...state, drafts: remaining })
    this.#publish()
    return { ...result, drafts: remaining }
  }

  async perform(request) {
    if (request.action === 'search') {
      const id = this.domain.global.get().mainSessionId
      const session = id && this.ctx.sessions.get(id)
      if (!session) throw new Error('Main session is unavailable')
      return searchHistory(session, request)
    }
    if (['topics', 'save', 'remove', 'dismiss'].includes(request.action)) {
      return this.#serializeSettings(async () => {
        const res = await this.#editTopics(request)
        if (!res?.error && request.action !== 'topics') this.#publish()
        return res
      })
    }
    if (request.action === 'schedule-toggle' || request.action === 'schedule-delete') {
      const scheduleApi = this.ctx.get('schedule')
      const mainId = this.domain.global.get().mainSessionId
      if (!scheduleApi || !mainId) throw new Error('Schedule service is unavailable')
      return this.schedule(
        scheduleApi,
        'schedule_edit',
        {
          id: request.id,
          expectedUpdatedAt: request.expectedUpdatedAt,
          action: request.action === 'schedule-delete' ? 'delete' : (request.resume ? 'resume' : 'pause'),
        },
        { agent: { id: mainId }, signal: AbortSignal.timeout(10000) },
      )
    }
    const agent = { id: this.domain.global.get().mainSessionId }
    const row = this.#ownedTask(agent, request.id)
    if (request.action === 'cancel') return this.cancel(agent, row.id)
    if (request.action === 'followup') {
      const resolved=await this.ctx.sessionController.resolveAgent(agent.id)
      if(resolved.error) throw resolved.error
      return this.followup(resolved.agent,row.id,request.text,'ui:'+request.key,AbortSignal.timeout(15000))
    }
    if (request.action === 'seen') return this.#update(row.id,async()=>{
      const current=this.#ownedTask(agent,row.id)
      if ((request.attempt??1)===current.attempt && TERMINAL.has(current.state) && !current.userSeenAt) {
        await this.tasks.put(row.id, { ...current, userSeenAt: new Date().toISOString() })
        this.#publish()
      }
      return this.#public(current)
    })
    return this.#public(row)
  }

  // Older task rows have no launch anchor. Match only an actual start tool
  // call by its idempotency key, never a later read or a quoted transcript.
  async #readOrigins(caller) {
    const missing = new Map([...this.tasks.entries()].map(([, row]) => row)
      .filter(row => row.caller === caller && row.originTurn == null)
      .map(row => [row.requestKey, row]))
    const origins = new Map()
    if (!missing.size) return origins
    const handle = await this.ctx.sessionPersistence.open(caller, 'read')
    try {
      let start
      for (let offset = 0; missing.size && !this.#closing; offset += 512) {
        const { events } = await handle.read(offset, 512)
        for (const event of events) {
          if (event.type === 'turn/start') start = event
          if (event.type !== 'assistant/message' || !start || event.data.turn !== start.data.turn) continue
          for (const block of event.data.message.content) {
            if (block.type !== 'tool-call' || block.name !== 'personal_task') continue
            let args
            try { args = JSON.parse(block.arguments) } catch { continue }
            if (args?.action !== 'start') continue
            const key = (typeof args.request_key === 'string' && args.request_key.trim()) || block.id
            const row = missing.get(key)
            if (!row || typeof args.task !== 'string' || row.prompt !== args.task.trim()) continue
            origins.set(row.id, { originTurn: start.data.turn, originSeq: start.seq })
            missing.delete(key)
          }
        }
        if (events.length < 512) break
      }
    } finally { await handle.close() }
    return origins
  }

  async *watch(signal) {
    const caller = await this.ensureMain()
    this.#legacyOrigins ??= this.#readOrigins(caller).catch(error => {
      this.log.warn('Unable to locate historical tasks: %s', error.message)
      return new Map()
    })
    const origins = await this.#legacyOrigins
    let sent = -1
    while (!signal.aborted && !this.#closing) {
      if (sent !== this.#revision) {
        sent = this.#revision
        const tasks = [...this.tasks.entries()].map(([, row]) => row)
          .filter(row => row.caller === caller)
          .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
          .map(row => ({
            id: row.id, label: row.label, state: row.state, updatedAt: row.updatedAt,
            attempt:row.attempt, followupCount:row.additions?.length??0,
            ...(row.resumedAt?{resumedAt:row.resumedAt}:{}),
            childSessionId: row.childSessionId, unread: !!row.createdAt && TERMINAL.has(row.state) && !row.userSeenAt,
            ...(row.result ? { preview: row.result.replace(/```[\s\S]*?```/g, ' ').replace(/[#*`>\s]+/g, ' ').trim().slice(0, 76) } : {}),
            ...(row.originTurn !== undefined ? { originTurn: row.originTurn, originSeq: row.originSeq } : origins.get(row.id)),
            ...(row.createdAt ? { createdAt: row.createdAt } : {}),
          }))
        const globalState = this.domain.global.get()
        const drafts = (globalState.drafts ?? []).map(({id, turn, alias}) => ({id, turn, alias}))
        const scheduleApi = this.ctx.get('schedule')
        let schedules = []
        if (scheduleApi && globalState.scheduleIds?.length) {
          try {
            schedules = await manageSchedule({
              api: scheduleApi,
              sessionId: caller,
              owned: globalState.scheduleIds,
              save: async () => {},
            }, 'schedule_list', {})
          } catch {
            schedules = []
          }
        }
        let topicHints = []
        try {
          const { topics } = await this.catalog({ action: 'topics' })
          topicHints = topics
            .slice()
            .sort((a, b) => Number(Boolean(b.nextStep || b.openQuestion)) - Number(Boolean(a.nextStep || a.openQuestion)))
            .slice(0, 3)
            .map(t => ({
              id: t.id,
              alias: t.aliases[0],
              summary: (t.nextStep || t.openQuestion || t.decision || '').slice(0, 44),
              kind: t.nextStep ? 'next' : t.openQuestion ? 'question' : 'decision',
            }))
        } catch {
          topicHints = []
        }
        const activeTool = this.#toolCalls.values().next().value ?? null
        const progress = this.#turnProgress ? {
          ...this.#turnProgress,
          activeTool,
          activeToolsCount: this.#toolCalls.size,
        } : null
        yield { tasks, drafts, schedules, topicHints, activity: activeTool, progress }
        continue
      }
      await new Promise(resolve => {
        const wake = () => {
          this.#listeners.delete(wake)
          signal.removeEventListener('abort', wake)
          resolve()
        }
        this.#listeners.add(wake)
        signal.addEventListener('abort', wake, { once: true })
      })
    }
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
      followupCount: task.additions?.length??0,
      ...(includeResult && task.previousResult && !task.result?{previousResult:task.previousResult}:{}),
      ...(task.detail ? { detail: task.detail } : {}),
      ...(includeResult && task.result ? { result: task.result } : {}),
      ...(includeResult && task.truncated ? { truncated: true } : {}),
    }
  }
}

export { NOTICE_SOURCE }
