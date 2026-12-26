import test from 'node:test'
import assert from 'node:assert/strict'
import {planRoll} from '../rolling.mjs'

const policy={budget:100,retain:30,minimum:20,keepReplies:2,idle:500}
const history=[{seq:0,type:'system/message',tokens:200},...Array.from({length:10},(_,i)=>({
  seq:i+1,tokens:10,final:i%2===1,time:100,
}))]

test('keep recent completed replies and exclude the system header',()=>{
  assert.deepEqual(planRoll(history,[],100,policy),{start:1,end:6})
  assert.deepEqual(planRoll(history,[],100,{...policy,retain:55}),{start:1,end:4})
})
test('earliest active origin protects its whole turn, including tool calls',()=>{
  assert.deepEqual(planRoll(history,[8,4],100,policy),{start:1,end:2})
  assert.equal(planRoll(history,[1],100,policy),undefined)
  assert.equal(planRoll(history,[undefined],100,policy),undefined)
})
test('idle trigger only rolls a sufficiently large fresh prefix',()=>{
  const short=history.slice(0,9)
  assert.equal(planRoll(short,[],599,policy),undefined)
  assert.deepEqual(planRoll(short,[],600,policy),{start:1,end:4})
  const checkpoint={seq:20,checkpoint:true,tokens:60}
  assert.equal(planRoll([checkpoint,...history.slice(7)],[],900,policy),undefined)
  assert.deepEqual(planRoll([checkpoint,...history.slice(5)],[7],900,policy),{start:20,end:6})
})
