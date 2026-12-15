import test from 'node:test'
import assert from 'node:assert/strict'
import { searchHistory } from '../history.mjs'

function log() {
  const events = []
  return {
    get seq(){ return events.length },
    add(type,data={}) {events.push({seq:events.length,time:Date.now(),type,data})},
    readEvents:async (start,end)=>events.slice(start,end),
  }
}
const text = value=>({type:'text',text:value})
test('only visible user and final assistant text is searchable',async()=>{
  const session=log()
  session.add('turn/start',{turn:1})
  session.add('user/message',{source:{kind:'user'},content:[text('宽字符ＳＳＤ')]})
  session.add('user/message',{source:{kind:'personal-topic'},content:[text('隐藏的上下文')]})
  session.add('assistant/message',{message:{content:[text('隐藏的中间步骤')]}})
  session.add('assistant/message',{message:{content:[{type:'thinking',text:'隐藏的推理'},text('回复内容')]}})
  session.add('turn/end')
  assert.deepEqual(await searchHistory(session,{query:'隐藏'}),{items:[]})
  assert.equal((await searchHistory(session,{query:'ssd'})).items[0].role,'user')
  assert.equal((await searchHistory(session,{query:'回复'})).items[0].role,'assistant')
})
test('bounded pagination preserves matches across chunk boundaries and new appends',async()=>{
  const session=log()
  for(let turn=1;turn<=55;turn++) {
    session.add('turn/start',{turn})
    session.add('user/message',{source:{kind:'user'},content:[text('记录 '+turn)]})
    for(let i=0;i<15;i++) session.add('step/start')
    session.add('turn/end')
  }
  const turns=[]
  let before
  do {
    const page=await searchHistory(session,{query:'记录',before})
    turns.push(...page.items.map(item=>item.originTurn))
    before=page.before
    session.add('turn/start',{turn:56})
    session.add('user/message',{source:{kind:'user'},content:[text('记录 56')]})
  } while(before)
  assert.deepEqual(turns,Array.from({length:55},(_,i)=>55-i))
})
