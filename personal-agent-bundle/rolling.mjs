// Only the personal preset mounts this plugin, alongside its own compaction service.
export const inject = ['compaction', 'tokenMeter', 'personalTasks']

export function planRoll(nodes, origins, now, policy) {
  const start = nodes[0]?.type === 'system/message' ? 1 : 0
  const history = nodes.slice(start)
  if (!history.length || history.some(n=>n.type==='system/message')) return
  const total = history.reduce((sum,n)=>sum+n.tokens,0)
  if (total < policy.retain + policy.minimum) return
  const replies = history.filter(n=>n.final)
  const latest = replies.at(-1)
  if (!latest || (total < policy.budget && now-latest.time < policy.idle)) return
  if (origins.some(seq=>!Number.isSafeInteger(seq))) return
  const anchor = origins.reduce((a,b)=>Math.min(a,b),Infinity)
  let removed=0, fresh=0, count=0, plan
  for (const node of history) {
    // A checkpoint may have a newer log seq than the messages following it.
    if (!node.checkpoint && node.seq>=anchor) break
    removed+=node.tokens
    if (!node.checkpoint) fresh+=node.tokens
    if (total-removed < policy.retain) break
    if (!node.final) continue
    if (++count > replies.length-policy.keepReplies) break
    if (fresh>=policy.minimum) plan={start:history[0].seq,end:node.seq}
  }
  return plan
}

export function apply(ctx) {
  const mode=process.env.DSH_PERSONAL_ROLLING
  if (!['rolling','task-aware'].includes(mode)) return
  const policy={budget:48000,retain:12000,minimum:8000,keepReplies:4,idle:30*60*1000}
  const logger=ctx.logger('personal-rolling')
  ctx.on('agent/pre-step',async ({agent,step,signal,messages},next)=>{
    const before=agent.session.seq
    const decision=await next()
    if (decision.kind==='reject' || step!==1 || signal.aborted ||
        !messages.some(m=>m.source?.kind==='user') || !agent.session.requestHeader()) return decision
    try {
      const session=agent.session
      // Leave native pressure and model-switch compaction in charge if they already changed history.
      if (session.seq!==before) return decision
      const measured=ctx.tokenMeter.measure(session)
      if (measured.totalTokens<policy.minimum+policy.retain) return decision
      const nodes=measured.nodes.map(({seq,tokens})=>{
        const {type,data,time}=session.eventAt(seq)
        return {seq,tokens,type,time,checkpoint:data.source?.kind==='compact-checkpoint',
          final:type==='assistant/message' && !data.message.content.some(b=>b.type==='tool-call')}
      })
      const origins=mode==='task-aware'?ctx.personalTasks.activeOrigins(agent):[]
      const plan=planRoll(nodes,origins,Date.now(),policy)
      if (plan) await ctx.compaction.compactRegion(plan.start,plan.end,agent,signal)
    } catch(error) {
      signal.throwIfAborted()
      logger.warn('Skipped proactive compaction: %s',error.message)
    }
    return decision
  },true)
}
