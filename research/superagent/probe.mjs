// Node 24 --experimental-transform-types. Pass a trusted upstream checkout.
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { execFileSync } from 'node:child_process'
const root = process.argv[2]
assert.equal(execFileSync('git',['-C',root,'rev-parse','HEAD'],{encoding:'utf8'}).trim(),'8c32a9dc5d72c033816c6a8110b37f40cf94fba4')
const source = file => import(pathToFileURL(resolve(root,'src/core',file)))
const { Intake } = await source('intake.ts')
const { threadKey, followupOwners } = await source('model.ts')
const ref = { source:'chat', id:'main' }
for (const [name,subscriptions,context,expected] of [
  ['shared',['A','B'],[],['A','B']],
  ['context only',['A','B'],['A','B'],[]],
  ['explicit reply',['B'],[],['B']],
  ['unbound',[],[],[]],
]) {
  const thread = {key:threadKey(ref),subscriptions,context,correlated:[],pending:[]}
  const triggers = new Map(), dispositions = new Map(), inputs = [], wakes = []
  const repo = {
    triggers:{get:id=>triggers.get(id),save:t=>triggers.set(t.id,t),
      disposition:id=>dispositions.get(id),saveDisposition:(id,d)=>dispositions.set(id,d)},
    threads:{get:k=>k===thread.key?thread:undefined, save:t=>assert.equal(t,thread)},
    tickets:{get:id=>({id})},
  }
  const intake = new Intake({repo,scope:{scope:()=>({listened:true})}},
    {addInput:t=>inputs.push(t.id),wake:id=>wakes.push(id)})
  const trigger = {id:'C',threads:[ref],at:new Date().toISOString(),human:true,text:'今晚吃什么？'}
  assert.equal(intake.receive(trigger),'stored')
  assert.equal(intake.receive(trigger),'duplicate')
  assert.deepEqual(inputs,subscriptions)
  assert.deepEqual(wakes,subscriptions)
  assert.deepEqual(followupOwners(trigger,repo),expected)
  assert.deepEqual(thread.pending,expected.length?[]:['C'])
  console.log(name,{inputs,wakes,owners:expected,pending:thread.pending})
}
