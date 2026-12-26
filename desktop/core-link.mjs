import {spawn} from 'node:child_process'
import {createInterface} from 'node:readline'
import {join} from 'node:path'
import {sessionLink} from '../protocol/client.mjs'

export function coreLink(emit,fixture){
  return sessionLink(emit,(receive,lost)=>{
    const ssh=join(process.env.SystemRoot||'','System32/OpenSSH/ssh.exe')
    const child=fixture?spawn(fixture.node,[fixture.bridge],{env:{...process.env,TELEMONO_HOME:fixture.home},windowsHide:true})
      :spawn(ssh,['-T','-o','BatchMode=yes','-o','StrictHostKeyChecking=yes','-o','ConnectTimeout=7',
        '-o','ServerAliveInterval=5','-o','ServerAliveCountMax=2','lbzpi@lbzpi',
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
