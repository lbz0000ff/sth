import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { writeFile } from 'node:fs/promises'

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
  const catalog = request => rpc('personal/act', { request })
  const initial = await catalog({ action: 'topics' })
  if (initial.topics.length) throw Error('Use a test profile with an empty topic catalog')

  function row(name, events) {
    const recalls = events.filter(event => event.type === 'user/message' && event.data.source.kind === 'personal-topic')
    return {
      name, ...countUsage(events), reply: answer(events).trim(),
      recalls: recalls.map(event => ({ topicId: event.data.source.topicId, seq: event.seq })),
      notices: events.filter(event => event.type === 'user/message' && event.data.source.kind === 'personal-task').length,
    }
  }

  async function run(variant, { nonce, topic, oldCode, newCode, returnToA }) {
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
      variant, topic, oldCode, newCode, rows,
      total: Object.fromEntries(['hit', 'miss', 'output'].map(metric => [
        metric, rows.reduce((total, entry) => total + entry[metric], 0),
      ])),
      worker: {
        id: worker.id, session: worker.childSessionId, result: worker.result,
        ...countUsage(workerPage.records.flatMap(record => record.type === 'event' ? [record.event] : [])),
      },
    }
  }

  // Independent identifiers prevent an earlier injected answer from leaking
  // into a later baseline. AB/BA balances position, not all cache effects.
  const runs = []
  for (const variant of ['baseline', 'on-demand', 'on-demand', 'baseline']) {
    const nonce = randomUUID().slice(0, 8)
    const topic = `orchid-${nonce}`
    const oldCode = `A_PRIOR_${nonce.toUpperCase()}`
    const newCode = `A_CURRENT_${randomUUID().slice(0, 8).toUpperCase()}`
    const returnToA = `Return to ${topic}. Reply with its current decision code only.`
    const revision = {
      id: topic,
      aliases: [`return to ${topic}`],
      version: 1,
      decision: newCode,
      openQuestion: 'Pending sizing review.',
      nextStep: 'Validate sizing with a local fixture.',
      source: 'Owner-entered test decision after the initial discussion.',
    }
    const current = await catalog({ action: 'topics' })
    if (current.topics.length) throw Error('Topic catalog changed during the benchmark')
    const installed = variant === 'on-demand'
      ? await catalog({ action: 'save', topic: revision, revision: current.revision }) : null
    if (installed?.error) throw Error('Could not reserve the test topic')
    try {
      runs.push(await run(variant, { nonce, topic, oldCode, newCode, returnToA }))
    } finally {
      if (installed) {
        const result = await catalog({ action: 'remove', id: topic, revision: installed.revision })
        if (result.error) throw Error('Concurrent edit detected. Preserved all notes, including ' + topic)
      }
    }
  }
  const report = {
    mainSession: main, design: 'AB/BA, independent topic keys, shared history', runs,
    averages: Object.fromEntries(['baseline','on-demand'].map(variant => {
      const samples = runs.filter(r => r.variant === variant)
      return [variant, Object.fromEntries(['hit','miss','output'].map(metric =>
        [metric, samples.reduce((sum,r) => sum + r.total[metric], 0) / samples.length]))]
    })),
  }
  await writeFile(new URL('personal-agent-topic-benchmark.json', home), JSON.stringify(report, null, 2))
  console.log(JSON.stringify(report, null, 2))
  return report
}
