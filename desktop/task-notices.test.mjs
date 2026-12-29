import {taskNotices} from './task-notices.mjs'
import {EventEmitter} from 'node:events'
import assert from 'node:assert/strict'
import test from 'node:test'
import {setTimeout as wait} from 'node:timers/promises'

test('reconnect diffs, read elsewhere, grouped updates and stale clicks',async()=>{
  const messages=[]
  let focus=false,opened=0
  const tracker=taskNotices({delay:0,focused:()=>focus,open:()=>opened++,notify:()=>{
    const note=new EventEmitter()
    note.show=()=>messages.push(note)
    note.close=()=>{note.closed=true;note.emit('close')}
    return note
  }})
  tracker.sync(['old'])
  tracker.sync(['old'])
  tracker.sync(['old','read-before-display'])
  tracker.sync(['old'])
  await wait(5)
  assert.equal(messages.length,0)
  tracker.sync(['old','new'])
  tracker.sync(['second','new','old'])
  await wait(5)
  assert.equal(messages.length,1)
  tracker.sync(['second','old'])
  assert(!messages[0].closed)
  tracker.sync(['old'])
  assert(messages[0].closed)
  messages[0].emit('click')
  assert.equal(opened,0)
  tracker.sync(['old','third'])
  await wait(5)
  messages[1].emit('click')
  assert.equal(opened,1)
  assert(messages[1].closed)
  focus=true
  tracker.sync(['old','fourth'])
  focus=false
  tracker.sync(['fourth','old'])
  await wait(5)
  assert.equal(messages.length,2)
  tracker.clear()
})
