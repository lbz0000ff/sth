import {archive} from './archive.mjs'
import {mkdtemp,readFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import assert from 'node:assert/strict'
const file=join(await mkdtemp(join(tmpdir(),'tm-archive-')),'history.sqlite')
const vault={encryptString:s=>Buffer.from(s),decryptString:b=>b.toString()}
let db=archive(file,vault)
function page(start,seq){
  return {sessionId:'same',start,seq,items:Array.from({length:seq-start},(_,i)=>({seq:start+i,role:i%2?'assistant':'user',text:'来自另一设备 '+(start+i)}))}
}
db.save('A',page(100,160))
db.save('A',page(0,50))
db.save('B',{sessionId:'same',items:[{seq:0,role:'user',text:'B only'}]})
db.close()
db=archive(file,vault)
assert.equal(db.ranges('A','same').length,2)
assert.throws(()=>db.save('A',{...page(50,100),items:[...page(50,100).items,{seq:-1}]}))
assert.equal(db.ranges('A','same').length,2)
assert.equal(db.sessions().find(s=>s.host==='A').count,110)
db.save('A',page(40,110))
db.save('A',page(0,160))
assert.equal(JSON.stringify(db.ranges('A','same')),'[{"lo":0,"hi":160}]')
let before,all=[]
do{
  const r=await db.read({host:'A',session:'same',before})
  before=r.before
  all.unshift(...r.items)
}while(before)
assert.deepEqual(all.map(x=>x.seq),Array.from({length:160},(_,i)=>i))
assert.equal((await db.read({host:'A',session:'same',query:'设备 １５９'})).items.length,1)
assert.equal((await db.read({host:'B',session:'same'})).items[0].text,'B only')
db.close()
assert(!(await readFile(file)).includes('来自另一设备'))
console.log('PASS two hosts, overlapping older pages, rollback, restart, de-duplication, encrypted history and search')
import {repairArchive} from './archive.mjs'
db=archive(file,vault)
db.save('A',page(1300,1310))
db.save('A',page(1700,1720))
await repairArchive(db,'A','same',async after=>page(after,after+512),()=>true)
assert.equal(db.ranges('A','same').length,1)
assert.equal(db.sessions().find(s=>s.host==='B').count,1)
db.close()
console.log('PASS automatic catch-up across multiple gaps without moving a different host cursor')
import {randomUUID} from 'node:crypto'
const one=randomUUID(),two=randomUUID()
db=archive(file,vault)
const oldCount=db.sessions().find(s=>s.host==='A').count
db.save(db.bind(one,'user@lan'),page(0,3))
db.close()
db=archive(file,vault)
const key=db.bind(one,'user@vpn')
db.save(key,page(1,5))
const other=db.bind(two,'user@vpn')
db.save(other,{sessionId:'same',items:[{seq:0,role:'user',text:'other host'}]})
assert.equal(db.sessions().find(s=>s.host===key).count,5)
assert.equal(db.sessions().find(s=>s.host===key).label,'user@vpn')
assert.equal((await db.read({host:other,session:'same'})).items[0].text,'other host')
assert.equal(db.bind(null,'A'),'A')
assert.equal(db.sessions().find(s=>s.host==='A').count,oldCount)
db.close()
console.log('PASS aliases share a stable archive and reused addresses isolate different Cores')
