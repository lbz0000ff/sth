// Each scenario has exactly two necessary pieces of evidence. Budget = two items.
import assert from 'node:assert/strict'

const scenarios = [
  { AB: 55, AC: 5, CD: 40 },
  { AB: 15, AC: 40, AD: 5, BC: 5, BD: 35 },
]
const items = ['A', 'B', 'C', 'D']
const pairs = items.flatMap((a,i) => items.slice(i+1).map(b => a+b))
const discount = 1 / Math.log2(3)

function evaluate(counts) {
  const cases = Object.entries(counts)
  const total = Object.values(counts).reduce((a,b) => a+b)
  const marginal = Object.fromEntries(items.map(item => [
    item, cases.reduce((sum,[gold,n]) => sum + (gold.includes(item) ? n : 0), 0) / total,
  ]))
  const ranked = [...items].sort((a,b) => marginal[b]-marginal[a])
  const top = ranked.slice(0,2).join('')
  console.log('Marginal probabilities', marginal, 'Top 2', top)
  const results = pairs.map(pair => {
    const [first, second] = [...pair].sort((a,b) => marginal[b]-marginal[a])
    const ndcg = (marginal[first] + discount*marginal[second]) / (1+discount)
    return {pair, expectedNDCG:ndcg.toFixed(4), complete:(counts[pair] ?? 0)/total}
  })
  console.table(results)
  const best = results.reduce((a,b) => a.complete > b.complete ? a : b)
  return {marginal, top, best:best.pair}
}
const [one,two] = scenarios.map(evaluate)
assert.deepEqual(one.marginal, two.marginal)
assert.equal(one.top, two.top)
assert.equal(one.best, 'AB')
assert.equal(two.best, 'AC')
