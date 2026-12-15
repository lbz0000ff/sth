import { scheduleTools } from './schedules.mjs'
import { fromHost } from './runtime.mjs'
import { NOTICE_SOURCE } from './host.mjs'

const [{ defineTool }, { createUserMessage }] = await Promise.all([
  fromHost('@deepseek-ai/dsh-tools'),
  fromHost('@deepseek-ai/dsh-llm'),
])

export const inject = ['tools', 'personalTasks', 'agents']

export function apply(ctx) {
  ctx.tools.register(defineTool({
    name: 'personal_task',
    description: 'Start, list, inspect or cancel a background task. Starting returns immediately.',
    environment: 'independent',
    parameters: {
      action: { type: 'string', required: true, enum: ['start', 'list', 'get', 'cancel'] },
      task: { type: 'string', description: 'Self-contained instructions for start.' },
      label: { type: 'string', description: 'Short title for start.' },
      request_key: { type: 'string', description: 'Stable key for an explicitly requested retry of the same start submission.' },
      task_id: { type: 'string', description: 'Task ID for get or cancel.' },
    },
    output: {
      schema: { type: 'string' },
      render: (_args, value) => [{ type: 'text', text: value }],
    },
    async execute(args, exec) {
      const { agent, callId } = exec
      if (args.action === 'start') {
        const task = args.task?.trim()
        const label = args.label?.trim()
        if (!task || task.length > 12_000 || !label || label.length > 120) {
          throw new Error('Start requires task (up to 12000 characters) and label (up to 120 characters)')
        }
        const requestKey = args.request_key?.trim() || callId
        if (!requestKey || requestKey.length > 200) throw new Error('Invalid task request key')
        return JSON.stringify(await ctx.personalTasks.start(agent, { task, label, requestKey, callId }))
      }
      if (args.action === 'list') return JSON.stringify(ctx.personalTasks.list(agent))
      if (!args.task_id) throw new Error('Get and cancel require task_id')
      return JSON.stringify(args.action === 'get'
        ? ctx.personalTasks.list(agent, args.task_id)
        : await ctx.personalTasks.cancel(agent, args.task_id))
    },
  }))

  ctx.tools.register(defineTool({
    name: 'propose_topic',
    description: 'Only when the user asks to remember a decision. Creates a draft for user review, never saves automatically.',
    environment: 'independent',
    parameters: {
      alias: { type: 'string', required: true, description: 'One distinctive phrase, 3-96 characters.' },
      decision: { type: 'string', required: true, description: 'Confirmed decision, up to 600 characters.' },
      open_question: { type: 'string' },
      next_step: { type: 'string' },
    },
    output: { schema: { type: 'string' }, render: (_args, value) => [{ type:'text', text:value }] },
    async execute(args, exec) {
      await ctx.personalTasks.propose(exec.agent, args)
      return 'Draft ready in the topic notebook. The user must review and save it to enable recall.'
    },
  }))

  ctx.inject(['schedule'], scope => {
    for (const [name,description,parameters] of scheduleTools) {
      scope.tools.register(defineTool({
        name, description, parameters, environment:'independent',
        output:{schema:{type:'string'},render:(_args,value)=>[{type:'text',text:value}]},
        async execute(args,exec) {
          if (name==='schedule_create' || name==='schedule_edit') {
            const session=exec.agent.session
            const start=scope.agents.turnBoundaryOf(session).openTurnStartSeq
            if (start==null || !(await session.readEvents(start)).some(e=>e.type==='user/message' && e.data.source.kind==='user')) {
              throw Error('Schedule changes require a direct user turn')
            }
          }
          return JSON.stringify(await scope.personalTasks.schedule(scope.schedule,name,args,exec))
        },
      }))
    }
  })

  ctx.on('agent/pre-step', async ({ agent, step, signal }, next) => {
    const decision = await next()
    if (decision.kind === 'reject' || step !== 1 || signal.aborted) return decision
    const notices = ctx.personalTasks.pendingNotices(agent)
    const topics = await ctx.personalTasks.recallTopic(agent, decision.messages, signal)
    if ((!notices.length && !topics?.length) || signal.aborted) return decision
    return {
      ...decision,
      messages: [
        ...decision.messages,
        ...notices.map(task => ({
          ...createUserMessage({
            source: { kind: NOTICE_SOURCE, form: 'notice', summary: `Personal task ${task.state}` },
            content: [{
              type: 'text',
              text: `Personal task notice: ${JSON.stringify({ id: task.id, label: task.label, state: task.state })}. Silent status only. Do not fetch or mention unless the user asks about this task.`,
            }],
          }),
          id: task.noticeId,
        })),
        ...(topics ?? []).map(topic => createUserMessage(topic)),
      ],
    }
  }, true)
}
