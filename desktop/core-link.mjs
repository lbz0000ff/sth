import {spawn} from 'node:child_process'
import {createInterface} from 'node:readline'
import {join} from 'node:path'
import {sessionLink} from '../protocol/client.mjs'
import {routes} from './routes.mjs'

export function coreLink(emit,fixture,target="lbzpi@lbzpi"){
  const paths=routes(undefined,target)
  return sessionLink((event,value)=>{
    if(event==='online')paths.connected()
    emit(event,value)
  },(receive,lost)=>{
    const route=paths.next()
    if(!fixture)emit('route',route.name)
    const ssh=join(process.env.SystemRoot||'','System32/OpenSSH/ssh.exe')
    const child=fixture?spawn(fixture.node,[fixture.bridge],{env:{...process.env,TELEMONO_HOME:fixture.home},windowsHide:true})
      :spawn(ssh,[...route.args,target,
        'cd ~/pa/.runtime && (if test -f telemono-core/protocol/bridge.mjs; then exec ./node/bin/node telemono-core/protocol/bridge.mjs; else exec ./node/bin/node project8443-core/protocol/bridge.mjs; fi)'],
        {windowsHide:true,stdio:['pipe','pipe','ignore']})
    fixture?.onSpawn?.(child)
    child.stdin.on('error',lost)
    child.on('error',lost).on('exit',lost)
    createInterface({input:child.stdout}).on('line',line=>{
      try{receive(JSON.parse(line))}catch{lost()}
    })
    return {
      send(frame){child.stdin.write(JSON.stringify(frame)+'\n')},
      close(){child.kill()}
    }
  })
}
