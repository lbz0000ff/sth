import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFile, unlink, writeFile } from 'node:fs/promises'
import { join, sep } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { pathToFileURL } from 'node:url'
import { connect } from './http.mjs'
import { loadDeployment } from '../../personal-agent-config.mjs'

const deployment = await loadDeployment()
const home = pathToFileURL(deployment.dshHome + sep)
const evidencePath = new URL('personal-agent-smoke.json', home)

async function ledger() {
  const file = new URL('storages/personal_agent.json', home)
  try { return JSON.parse(await readFile(file, 'utf8')) }
  catch (error) {
    if (error.code === 'ENOENT') return null
    throw error
  }
}

async function until(read, label, milliseconds = 90_000) {
  const deadline = Date.now() + milliseconds
  while (Date.now() < deadline) {
    const value = await read()
    if (value) return value
    await delay(400)
  }
  throw new Error(`Timed out waiting for ${label}`)
}

const rpc = await connect(deployment)
const main = await until(async () => {
  const state = (await ledger())?.global
  return state?.ready && state.mainSessionId
}, 'a pinned personal session')

async function history(sessionId = main) {
  const page = await rpc('session/events', {
    request: { address: { kind: 'session', sessionId }, maxMessages: 200 },
  })
  return page.records.filter(row => row.type === 'event').map(row => row.event)
}

const text = event => (event.data.message?.content ?? event.data.content ?? [])
  .filter(part => part.type === 'text').map(part => part.text).join('')

async function prompt(input, sessionId = main) {
  const last = (await history(sessionId)).at(-1)?.seq ?? -1
  const requestId = randomUUID()
  const receipt = await rpc('session/prompt', {
    request: { requestId, sessionId, mode: 'queue', content: [{ type: 'text', text: input }] },
  })
  assert.equal(receipt.accepted, true)
  return { last, requestId, sessionId }
}

async function settled(input) {
  return until(async () => {
    const events = (await history(input.sessionId)).filter(event => event.seq > input.last)
    const user = events.find(event => event.type === 'user/message' && event.data.source.rpcId === input.requestId)
    if (!user) return false
    const end = events.find(event => event.type === 'turn/end' && event.seq > user.seq)
    return end && events.filter(event => event.seq <= end.seq)
  }, 'the submitted turn to settle')
}

const answer = events => events.filter(event => event.type === 'assistant/message').map(text).join('\n')
const readTask = async key => Object.values((await ledger())?.tables?.tasks ?? {}).find(task => task.requestKey === key)
const notices = (events, id) => events.filter(event =>
  event.type === 'user/message' && event.data.source.kind === 'personal-task' && event.data.id === id,
).length

if (process.argv[2] === 'before-restart') {
  const initial = await settled(await prompt('For this test the design A decision is A_USE_SQLITE. Reply exactly A_RECORDED.'))
  assert.match(answer(initial), /A_RECORDED/)

  const requestKey = `restart-smoke-${randomUUID()}`
  const marker = `B_RESULT_${randomUUID().slice(0, 8).toUpperCase()}`
  const task = `Return exactly ${marker}. Do not use any tools.`
  const instruction = `Call personal_task now with these exact arguments: ${JSON.stringify({
    action: 'start', label: 'Background verification B', task, request_key: requestKey,
  })}. After the tool returns, reply TASK_ACCEPTED and do not poll or read the result.`
  const submitted = await prompt(instruction)
  const taskRow = await until(() => readTask(requestKey), 'worker registration')
  const whilePending = taskRow.state
  assert.ok(['starting', 'running'].includes(whilePending), `Expected a pending Worker, found ${whilePending}`)
  const dispatch = await settled(submitted)
  assert.match(answer(dispatch), /TASK_ACCEPTED/)
  const result = await until(async () => {
    const row = await readTask(requestKey)
    if (['failed', 'interrupted', 'cancelled'].includes(row?.state)) throw new Error(`Worker ${row.state}: ${row.detail}`)
    return row?.state === 'completed' && row
  }, 'durable Worker completion')
  assert.equal(result.result.trim(), marker)
  assert.equal(notices(await history(), result.noticeId), 0)
  await writeFile(evidencePath, JSON.stringify({ main, requestKey, marker, taskId: result.id, noticeId: result.noticeId, whilePending }, null, 2))
  console.log(JSON.stringify({ stage: 'before-restart', main, taskId: result.id, workerSession: result.childSessionId, whilePending, result: marker, notices: 0 }))
} else if (process.argv[2] === 'after-restart') {
  const fixture = JSON.parse(await readFile(evidencePath, 'utf8'))
  assert.equal(main, fixture.main)
  assert.equal((await readTask(fixture.requestKey)).result.trim(), fixture.marker)
  assert.equal(notices(await history(), fixture.noticeId), 0)
  const queried = await settled(await prompt(`We are switching to unrelated topic C first: use personal_task get with task ID ${fixture.taskId} and report its exact result.`))
  assert.match(answer(queried), new RegExp(fixture.marker))
  assert.equal(notices(await history(), fixture.noticeId), 1)
  const resumed = await settled(await prompt('Back to design A. Reply with the design decision token I gave earlier.'))
  assert.match(answer(resumed), /A_USE_SQLITE/)
  assert.equal(notices(await history(), fixture.noticeId), 1)
  console.log(JSON.stringify({ stage: 'after-restart', main, taskId: fixture.taskId, result: fixture.marker, notices: 1, earlierDecision: 'A_USE_SQLITE' }))
} else if (process.argv[2] === 'replay-request') {
  const fixture = JSON.parse(await readFile(evidencePath, 'utf8'))
  assert.equal(main, fixture.main)
  const args = {
    action: 'start', label: 'Background verification B',
    task: `Return exactly ${fixture.marker}. Do not use any tools.`,
    request_key: fixture.requestKey,
  }
  const replay = await settled(await prompt(`Test the duplicate request. Call personal_task with these exact arguments: ${JSON.stringify(args)}. Report the task ID from the tool.`))
  assert.match(answer(replay), new RegExp(fixture.taskId))
  const matching = Object.values((await ledger()).tables.tasks).filter(task => task.requestKey === fixture.requestKey)
  assert.equal(matching.length, 1)
  assert.equal(notices(await history(), fixture.noticeId), 1)
  console.log(JSON.stringify({ stage: 'replay-request', taskId: fixture.taskId, matchingTasks: 1, notices: 1 }))
} else if (process.argv[2] === 'cancel') {
  const requestKey = `cancel-smoke-${randomUUID()}`
  const submitted = await prompt(`Call personal_task with these exact arguments: ${JSON.stringify({
    action: 'start', label: 'Cancellation verification',
    task: 'Write out the factorial of each integer from 1 through 1000, line by line. Do not use tools.',
    request_key: requestKey,
  })}. Once accepted, reply TASK_ACCEPTED without waiting for the worker.`)
  const row = await until(async () => {
    const task = await readTask(requestKey)
    return task?.state === 'running' && task
  }, 'a running Worker to cancel')
  const cancelled = await prompt(`Use personal_task cancel with task ID ${row.id}. Report the returned state.`)
  const dispatch = await settled(submitted)
  assert.match(answer(dispatch), /TASK_ACCEPTED/)
  await settled(cancelled)
  const final = await readTask(requestKey)
  assert.equal(final.state, 'cancelled')
  console.log(JSON.stringify({ stage: 'cancel', taskId: row.id, state: final.state }))
} else if (process.argv[2] === 'receipt-restart') {
  const fixture = JSON.parse(await readFile(evidencePath, 'utf8'))
  assert.equal(main, fixture.main)
  assert.equal(notices(await history(), fixture.noticeId), 1)
  assert.match(answer(await settled(await prompt('After this restart, reply exactly RECEIPT_CHECKED.'))), /RECEIPT_CHECKED/)
  assert.equal(notices(await history(), fixture.noticeId), 1)
  console.log(JSON.stringify({ stage: 'receipt-restart', main, taskId: fixture.taskId, notices: 1 }))
} else if (process.argv[2] === 'baseline') {
  const { sessionId } = await rpc('session/create', { request: { agentPreset: 'standard' } })
  let standard
  try {
    standard = await settled(await prompt('For this test the design A decision is A_USE_SQLITE. Reply exactly A_RECORDED.', sessionId))
    assert.match(answer(standard), /A_RECORDED/)
  } finally {
    await rpc('workspace/archiveSession', { request: { sessionId } })
  }
  const summarize = events => {
    const header = events.find(event => event.type === 'request/header')
    const reply = events.find(event => event.type === 'assistant/message')
    return {
      tools: header?.data.header.tools?.map(tool => tool.name),
      model: reply?.data.message.source.model,
      usage: reply?.data.usage,
    }
  }
  const personalHistory = await history()
  const baseline = { standard: summarize(standard), personal: summarize(personalHistory) }
  await writeFile(new URL('personal-agent-baseline.json', home), JSON.stringify(baseline, null, 2))
  console.log(JSON.stringify(baseline, null, 2))
} else if (process.argv[2] === 'tool-surfaces') {
  const fixture = JSON.parse(await readFile(evidencePath, 'utf8'))
  const task = await readTask(fixture.requestKey)
  const worker = await rpc('session/events', {
    request: {
      address: { kind: 'subagent', mode: 'continuable', parentSessionId: main, childSessionId: task.childSessionId },
      maxMessages: 30,
    },
  })
  const toolsFor = events => events.findLast(event => event?.type === 'request/header').data.header.tools.map(tool => tool.name)
  const personal = toolsFor(await history())
  const workerTools = toolsFor(worker.records.map(row => row.event))
  const expected=['personal_task','propose_topic','read','read_image','grep','glob','web_fetch',
    'schedule_create','schedule_list','schedule_view','schedule_edit']
  assert.deepEqual(personal.filter(t=>t!=='web_search').sort(),expected.sort())
  for (const tool of ['glob','grep','read','read_image']) assert(workerTools.includes(tool))
  assert(workerTools.every(tool=>['glob','grep','read','read_image','web_fetch','web_search'].includes(tool)))
  console.log(JSON.stringify({ personal, worker: workerTools }))
} else if (process.argv[2] === 'topics') {
  const { testTopics } = await import('./topic-roundtrip.mjs')
  await testTopics({ main, home, rpc, prompt, settled, answer, until, readTask })
} else if (process.argv[2] === 'workspace-config') {
  const previous = JSON.parse(await readFile(evidencePath, 'utf8'))
  assert.equal(main, previous.main)
  assert.equal((await readTask(previous.requestKey)).result.trim(), previous.marker)
  const nonce = randomUUID()
  const requestKey = `workspace-config-${nonce}`
  const filename = `.personal-workspace-probe-${nonce}.txt`
  const fixture = join(deployment.workspace, filename)
  const marker = `WORKSPACE_${randomUUID()}`
  await writeFile(fixture, marker, { flag: 'wx' })
  try {
    const reply = await settled(await prompt(`Call personal_task with these exact arguments: ${JSON.stringify({
      action: 'start', label: 'Configured workspace verification',
      task: `Read the workspace-relative file ${filename}. Return its exact text only.`,
      request_key: requestKey,
    })}. Then reply WORKSPACE_TASK_ACCEPTED.`))
    assert.match(answer(reply), /WORKSPACE_TASK_ACCEPTED/)
    const worker = await until(async () => {
      const task = await readTask(requestKey)
      if (['failed', 'interrupted', 'cancelled'].includes(task?.state)) throw new Error(`Worker ${task.state}: ${task.detail}`)
      return task?.state === 'completed' && task
    }, 'a completed workspace probe')
    assert.equal(worker.result.trim(), marker)
    const page = await rpc('session/events', {
      request: {
        address: { kind: 'subagent', mode: 'continuable', parentSessionId: main, childSessionId: worker.childSessionId },
        maxMessages: 30,
      },
    })
    assert.ok(page.records.some(({ event }) => event?.type === 'tool/call' && event.data.name === 'read'))
    assert.equal(notices(await history(), previous.noticeId), 1)
    console.log(JSON.stringify({ main, priorTaskRecovered: true, priorNotices: 1, workspace: deployment.workspace, workerRead: true }))
  } finally {
    await unlink(fixture)
  }
} else if (process.argv[2] === 'inspect') {
  console.log(JSON.stringify((await history()).slice(-25).map(event => ({
    type: event.type,
    seq: event.seq,
    ...(['turn/end', 'request/error', 'step/end', 'assistant/attempt'].includes(event.type) ? { data: event.data } : {}),
    ...(event.type === 'assistant/message' ? { text: text(event), usage: event.data.usage } : {}),
    ...(event.type === 'request/header' ? { tools: event.data.header.tools?.map(tool => tool.name) } : {}),
    ...(event.type === 'tool/result' ? { text: text(event) } : {}),
  })), null, 2))
} else {
  throw new Error('Use before-restart, after-restart, replay-request, cancel, receipt-restart, baseline, tool-surfaces, topics, workspace-config or inspect')
}
