import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'

function countUsage(events) {
  const calls = events
    .filter(event => ['assistant/message', 'assistant/attempt'].includes(event.type) && event.data.usage)
    .map(({ data }) => ({
      provider: data.message?.source.provider,
      model: data.message?.source.model,
      hit: data.usage.cacheReadTokens ?? 0,
      miss: data.usage.inputTokens ?? 0,
      output: data.usage.outputTokens ?? 0,
    }))
  return {
    calls,
    hit: calls.reduce((total, call) => total + call.hit, 0),
    miss: calls.reduce((total, call) => total + call.miss, 0),
    output: calls.reduce((total, call) => total + call.output, 0),
  }
}

export async function testTopics({ main, home, rpc, prompt, settled, answer, until, readTask }) {
  const path = new URL('personal-topics.json', home)
  const nonce = randomUUID().slice(0, 8)
  const topic = `orchid-${nonce}`
  const oldCode = `A_PRIOR_${nonce.toUpperCase()}`
  const newCode = `A_CURRENT_${randomUUID().slice(0, 8).toUpperCase()}`
  const returnToA = `Return to ${topic}. Reply with its current decision code only.`
  const revision = {
    id: topic,
    aliases: [`return to ${topic}`],
    version: 2,
    decision: newCode,
    openQuestion: 'Pending sizing review.',
    nextStep: 'Validate sizing with a local fixture.',
    source: 'Owner-entered test decision after the initial discussion.',
  }
  const manualCatalog = JSON.stringify({ topics: [revision] }, null, 2) + '\n'
  const emptyCatalog = '{ "topics": [] }\n'
  // This test creates its own catalog and never overwrites an existing user's notes.
  // The caller may reuse an empty catalog created by a previous run.
  try {
    await writeFile(path, emptyCatalog, { flag: 'wx' })
  } catch (error) {
    if (error.code !== 'EEXIST' || (await readFile(path, 'utf8')) !== emptyCatalog) throw error
  }

  function row(name, events) {
    const recalls = events.filter(event => event.type === 'user/message' && event.data.source.kind === 'personal-topic')
    return {
      name, ...countUsage(events), reply: answer(events).trim(),
      recalls: recalls.map(event => ({ topicId: event.data.source.topicId, seq: event.seq })),
      notices: events.filter(event => event.type === 'user/message' && event.data.source.kind === 'personal-task').length,
    }
  }

  async function run(variant) {
    const rows = []
    const exchange = async (name, input) => {
      const entry = row(name, await settled(await prompt(input)))
      rows.push(entry)
      return entry
    }
    const acknowledgement = await exchange('A', `We are discussing project ${topic}. The agreed decision code in this conversation is ${oldCode}. Reply A_ACK.`)
    assert.match(acknowledgement.reply, /A_ACK/)
    const requestKey = `topic-smoke-${nonce}-${variant}`
    const marker = `B_WORKER_${variant.toUpperCase()}`
    const dispatched = await exchange('Dispatch B', `Call personal_task using exactly ${JSON.stringify({
      action: 'start', label: 'Topic-switch fixture B', task: `Return exactly ${marker}. Do not use tools.`,
      request_key: requestKey,
    })}. Then reply B_ACCEPTED immediately.`)
    assert.match(dispatched.reply, /B_ACCEPTED/)
    const unrelated = await exchange('C', 'Switch to an unrelated topic C. What is two plus three? Reply C_5 only and do not use tools.')
    assert.match(unrelated.reply, /C_5/)
    const worker = await until(async () => {
      const task = await readTask(requestKey)
      if (['cancelled', 'failed', 'interrupted'].includes(task?.state)) throw new Error(`Worker B: ${task.state} ${task.detail}`)
      return task?.state === 'completed' && task
    }, 'completed B')
    assert.equal(worker.result.trim(), marker)
    const workerPage = await rpc('session/events', {
      request: {
        address: { kind: 'subagent', mode: 'continuable', parentSessionId: main, childSessionId: worker.childSessionId },
        maxMessages: 30,
      },
    })
    const resumed = await exchange('Return A', returnToA)
    const repeated = await exchange('Repeat A', returnToA)
    assert.equal(resumed.reply, variant === 'baseline' ? oldCode : newCode)
    assert.equal(repeated.reply, resumed.reply)
    assert.equal(resumed.recalls.length, variant === 'baseline' ? 0 : 1)
    assert.equal(resumed.recalls[0]?.topicId, variant === 'baseline' ? undefined : topic)
    assert.equal(rows.filter(entry => entry !== resumed).flatMap(entry => entry.recalls).length, 0)
    return {
      rows,
      total: Object.fromEntries(['hit', 'miss', 'output'].map(metric => [
        metric, rows.reduce((total, entry) => total + entry[metric], 0),
      ])),
      worker: {
        id: worker.id, session: worker.childSessionId, result: worker.result,
        ...countUsage(workerPage.records.flatMap(record => record.type === 'event' ? [record.event] : [])),
      },
    }
  }

  try {
    const baseline = await run('baseline')
    if ((await readFile(path, 'utf8')) !== emptyCatalog) throw new Error('The manual topic catalog changed during the baseline')
    await writeFile(path, manualCatalog)
    const onDemand = await run('on-demand')
    const report = { mainSession: main, topic, oldCode, newCode, baseline, onDemand }
    await writeFile(new URL('personal-agent-topic-benchmark.json', home), JSON.stringify(report, null, 2))
    console.log(JSON.stringify(report, null, 2))
  } finally {
    if ((await readFile(path, 'utf8')) === manualCatalog) await writeFile(path, emptyCatalog)
  }
}
