// Offline diagnostic. Synthetic fixtures only. Each query starts with a fresh receipt map.
import { join } from 'node:path'
import { loadDeployment } from '../../personal-agent-config.mjs'
// Follow the same DSH dependency resolution as tests/topics.test.mjs.
const launcher = process.argv[1]
process.argv[1] = join((await loadDeployment()).dshSource, 'apps/cli/src/bin.ts')
const { selectTopics } = await import('../../personal-agent-bundle/topics.mjs')
process.argv[1] = launcher

const examples = [
  ['travel', '东京旅行', '暂时没有订票', '东京旅行订票了吗？', '请把「东京旅行」翻译成英文。', '去日本首都那趟，我买票了没？', '巴黎有哪些景点？'],
  ['backup', '备份计划', '每季度恢复测试', '备份计划里多久测一次恢复？', '不要参考我的备份计划，只解释 RAID。', '咱们定好隔多久做一次灾备恢复演练？', '什么是 SHA-256？'],
  ['ui', '头像设计', '浅蓝色复古终端', '头像设计最后选了什么？', '数一下「头像设计」几个字。', '咱们给助手选的那个小图标长什么样？', '天空为什么是蓝的？'],
  ['job', '简历版本', '已选择示例版 A', '简历版本选的是哪个？', '用简历版本四个字造句，不涉及我的情况。', '上次投递那份 CV 最终挑了哪版？', '什么是二叉树？'],
]
const topics = examples.map(([id, alias, decision]) => ({
  id, aliases:[alias], version:1, decision, source:'synthetic',
}))
const labels = ['直接问', '同词无关', '改写', '无关对照']
if (process.argv.includes('--bm25')) {
  const { runLesson } = await import('./bm25.mjs')
  runLesson(topics, examples, labels, selectTopics)
} else {
  runBaseline()
}
function runBaseline() {
const totals = labels.map(group => ({group, cases:0, exact:0, extra:0, missed:0}))
for (const [id, , , ...queries] of examples) {
  queries.forEach((query, i) => {
    const expected = i === 0 || i === 2 ? [id] : []
    const actual = selectTopics(topics, query, {}).map(item => item.source.topicId)
    const row = totals[i]
    row.cases++
    if (expected.join() === actual.join()) row.exact++
    if (actual.some(key => !expected.includes(key))) row.extra++
    if (expected.some(key => !actual.includes(key))) row.missed++
    console.log(row.group, query, 'expected', expected, 'selected', actual)
  })
}
console.table(totals)
}
