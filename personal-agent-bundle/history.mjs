// Only search ordinary user text and visible assistant replies in the fixed
// conversation. Never index tool arguments, thinking, attachments or context.
const normalize = value => value.normalize('NFKC').replace(/\s+/gu, ' ').trim()

export async function searchHistory(session, { query, before }) {
  const needle = normalize(query).toLowerCase()
  const items = []
  if (!needle) return { items }
  let end = Math.min(session.seq, before ?? session.seq)
  let match
  let scanned = 0
  let finalReply = true
  while (end > 0) {
    const start = Math.max(0, end - 256)
    const events = await session.readEvents(start, end)
    for (let i = events.length - 1; i >= 0; i--) {
      const { type, data, seq, time } = events[i]
      scanned++
      if (type === 'turn/start') {
        if (match) items.push({ ...match, originTurn:data.turn, originSeq:seq })
        if (items.length >= 20 || scanned >= 10000) return seq ? { items, before:seq } : { items }
        match = undefined
        finalReply = true
        continue
      }
      const user = type === 'user/message' && data.source?.kind === 'user'
      const reply = type === 'assistant/message' && finalReply
      if (reply) finalReply = false
      if (!user && !reply) continue
      const content = user ? data.content : data.message.content
      const text = normalize(content.filter(p=>p.type==='text').map(p=>p.text).join(' '))
      const index = text.toLowerCase().indexOf(needle)
      if (index < 0) continue
      const left = Math.max(0,index - 38)
      const right = index + needle.length + 72
      match = { role:user?'user':'assistant', time, snippet:
        (left ? '…' : '') + text.slice(left,right) + (right < text.length ? '…' : '') }
    }
    end = start
  }
  return { items }
}
