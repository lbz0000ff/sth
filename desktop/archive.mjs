import {DatabaseSync} from 'node:sqlite'
import {randomBytes,createCipheriv,createDecipheriv} from 'node:crypto'
import {setImmediate as yieldLoop} from 'node:timers/promises'

const valid=n=>Number.isSafeInteger(n)&&n>=0
// Only local trusted code supplies the host label or reads this database.
// Protect the data key with the desktop OS keystore. Metadata remains searchable.
export function archive(file,vault){
  const db=new DatabaseSync(file)
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=2000;
    CREATE TABLE IF NOT EXISTS hosts(host TEXT PRIMARY KEY,label TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS vault(id INTEGER PRIMARY KEY,wrapped BLOB NOT NULL);
    CREATE TABLE IF NOT EXISTS messages(
      host TEXT,session TEXT,seq INTEGER,role TEXT,body BLOB,time INTEGER,saved INTEGER,
      PRIMARY KEY(host,session,seq)) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS spans(
      host TEXT,session TEXT,lo INTEGER,hi INTEGER,PRIMARY KEY(host,session,lo)) WITHOUT ROWID;`)
  let key
  try{
    const row=db.prepare('SELECT wrapped FROM vault WHERE id=1').get()
    if(row)key=Buffer.from(vault.decryptString(Buffer.from(row.wrapped)),'base64')
    else{
      key=randomBytes(32)
      db.prepare('INSERT INTO vault VALUES(1,?)').run(vault.encryptString(key.toString('base64')))
    }
    if(key.length!==32)throw Error('Archive key unavailable')
  }catch(e){db.close();throw e}
  const insert=db.prepare('INSERT OR IGNORE INTO messages VALUES(?,?,?,?,?,?,?)')
  const exists=db.prepare('SELECT 1 FROM messages WHERE host=? AND session=? AND seq=?')
  const ranges=db.prepare('SELECT min(lo) lo,max(hi) hi FROM spans WHERE host=? AND session=? AND hi>=? AND lo<=?')
  const remove=db.prepare('DELETE FROM spans WHERE host=? AND session=? AND hi>=? AND lo<=?')
  const add=db.prepare('INSERT INTO spans VALUES(?,?,?,?)')
  function aad(host,session,seq,role){return Buffer.from(JSON.stringify([host,session,seq,role]))}
  function decode(row){
    const data=Buffer.from(row.body)
    const cipher=createDecipheriv('aes-256-gcm',key,data.subarray(0,12))
    cipher.setAAD(aad(row.host,row.session,row.seq,row.role))
    cipher.setAuthTag(data.subarray(12,28))
    return Buffer.concat([cipher.update(data.subarray(28)),cipher.final()]).toString()
  }
  return {
    bind(coreId,label){
      if(!coreId)return label
      const host='core:'+coreId
      db.prepare('INSERT INTO hosts VALUES(?,?) ON CONFLICT(host) DO UPDATE SET label=excluded.label').run(host,label)
      return host
    },
    save(host,{sessionId:session,items,start,seq:end}){
      if(!host||typeof session!=='string'||!session||session.length>256||!Array.isArray(items))throw Error('Invalid archive page')
      const span=start!==undefined||end!==undefined
      if(span&&(!valid(start)||!valid(end)||start>end))throw Error('Invalid cursor')
      db.exec('BEGIN IMMEDIATE')
      try{
        for(const {seq,role,text,time} of items){
          if(!valid(seq)||!['assistant','user'].includes(role)||typeof text!=='string'||(span&&(seq<start||seq>=end)))throw Error('Invalid message')
          if(!text||exists.get(host,session,seq))continue
          const iv=randomBytes(12)
          const cipher=createCipheriv('aes-256-gcm',key,iv)
          cipher.setAAD(aad(host,session,seq,role))
          const body=Buffer.concat([cipher.update(text,'utf8'),cipher.final()])
          insert.run(host,session,seq,role,Buffer.concat([iv,cipher.getAuthTag(),body]),valid(time)?time:null,Date.now())
        }
        if(span&&end>start){
          const {lo,hi}=ranges.get(host,session,start,end)
          remove.run(host,session,start,end)
          add.run(host,session,Math.min(lo??start,start),Math.max(hi??end,end))
        }
        db.exec('COMMIT')
      }catch(e){db.exec('ROLLBACK');throw e}
    },
    ranges(host,session){return db.prepare('SELECT lo,hi FROM spans WHERE host=? AND session=? ORDER BY lo').all(host,session)},
    sessions(){return db.prepare('SELECT host,label,session,count(*) count,max(saved) updated FROM messages LEFT JOIN hosts USING(host) GROUP BY host,session ORDER BY updated DESC').all()},
    async read({host,session,before=Number.MAX_SAFE_INTEGER,query=''}){
      if(!valid(before)||typeof query!=='string'||query.length>200)throw Error('Invalid query')
      const stmt=db.prepare('SELECT * FROM messages WHERE host=? AND session=? AND seq<? ORDER BY seq DESC LIMIT 64')
      const words=query.normalize('NFKC').toLowerCase().split(/\s+/u).filter(Boolean),items=[]
      while(true){
        const rows=stmt.all(host,session,before)
        for(const row of rows){
          const text=decode(row)
          before=row.seq
          if(words.length){
            const normalized=text.normalize('NFKC').toLowerCase()
            if(!words.every(word=>normalized.includes(word)))continue
          }
          if(items.length===50)return {before:items.at(-1).seq,items:items.reverse()}
          items.push({seq:row.seq,role:row.role,time:row.time,text})
        }
        if(rows.length<64)return {items:items.reverse()}
        await yieldLoop()
      }
    },
    close(){key.fill(0);db.close()}
  }
}

// v1 authenticates the host via the transport. Old servers omit page identity.
export async function checkedHistory(request,active,fetchPage){
  const {host,session,generation,cursor}=request
  if(!host||!session||!valid(generation)||!valid(cursor))throw Error('Invalid history request')
  const page=await fetchPage(cursor)
  const current=active()
  if(!current||current.generation!==generation||current.host!==host||current.session!==session)
    throw Error('Stale history')
  return validatePage(page,host,session,cursor)
}

function validatePage(page,host,session,cursor){
  if(page?.start!==cursor||!valid(page.seq)||page.seq<=cursor||
    (page.sessionId!==undefined&&page.sessionId!==session)||
    (page.host!==undefined&&page.host!==host)||!Array.isArray(page.items)||
    page.items.some(item=>!valid(item?.seq)||item.seq<cursor||item.seq>=page.seq))
    throw Error('History discontinuity')
  return {...page,sessionId:session}
}

// Fill holes between previously visited ranges. Never overwrite the live RPC
// cursor or fetch a session the user has not opened.
export async function repairArchive(db,host,sessionId,fetchPage,current){
  const spans=db.ranges(host,sessionId)
  let next=spans[0]?.hi
  for(const [index,row] of spans.entries()){
    if(index===0)continue
    let after=next
    while(after<row.lo&&current()){
      const page=await fetchPage(after)
      if(!current())return
      db.save(host,validatePage(page,host,sessionId,after))
      after=page.seq
      await yieldLoop()
    }
    next=Math.max(after,row.hi)
  }
}
