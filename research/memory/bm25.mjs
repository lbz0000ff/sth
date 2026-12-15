// Chinese character bigrams, plus whole Latin words and numbers.
function tokenize(text) {
  const tokens = []
  for (const [part] of text.normalize('NFKC').toLowerCase().matchAll(/\p{Script=Han}+|[a-z0-9]+/gu)) {
    if (/^[a-z0-9]/.test(part)) tokens.push(part)
    else {
      const chars = Array.from(part)
      for (let i = 1; i < chars.length; i++) tokens.push(chars[i-1] + chars[i])
    }
  }
  return tokens
}

function buildIndex(topics) {
  const postings = new Map()
  const lengths = new Map()
  for (const {id, aliases, decision} of topics) {
    const words = tokenize([...aliases, decision].join(' '))
    lengths.set(id, words.length)
    for (const word of words) {
      if (!postings.has(word)) postings.set(word, new Map())
      const docs = postings.get(word)
      docs.set(id, (docs.get(id) ?? 0) + 1)
    }
  }
  const average = [...lengths.values()].reduce((sum, n) => sum + n, 0) / topics.length
  return function search(query) {
    const scores = new Map()
    const k1 = 1.2
    const b = 0.75
    for (const word of new Set(tokenize(query))) {
      const docs = postings.get(word)
      if (!docs) continue
      const idf = Math.log1p((topics.length - docs.size + 0.5) / (docs.size + 0.5))
      for (const [id, tf] of docs) {
        const norm = 1 - b + b * lengths.get(id) / average
        const contribution = idf * tf * (k1 + 1) / (tf + k1 * norm)
        const result = scores.get(id) ?? {id, score:0, hits:[]}
        result.score += contribution
        result.hits.push(word)
        scores.set(id, result)
      }
    }
    return [...scores.values()].sort((a,b) => b.score - a.score)
  }
}

export function runLesson(topics, examples, labels, selectTopics) {
  const search = buildIndex(topics)
  const rows = []
  for (const [id, , , ...queries] of examples) {
    queries.forEach((query, i) => {
      const first = search(query)[0]
      rows.push({
        group: labels[i], query,
        expected: i === 0 || i === 2 ? id : '∅',
        alias: selectTopics(topics,query,{}).map(m => m.source.topicId).join(',') || '∅',
        bm25: first?.id ?? '∅', score: first?.score.toFixed(3) ?? '0',
        hits: first?.hits.join(' ') ?? '',
      })
    })
  }
  console.table(rows)
  console.table(labels.map(group => {
    const cases = rows.filter(row => row.group === group)
    const correct = key => cases.filter(row => row[key] === row.expected).length
    return {group, cases:cases.length, alias:correct('alias'), bm25:correct('bm25')}
  }))
  const index = process.argv.indexOf('--query')
  if (index >= 0 && process.argv[index+1]) {
    const query = process.argv[index+1]
    console.log('自定义问题', query, '分词', tokenize(query))
    console.table(search(query))
  }
}
