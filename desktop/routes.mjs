// Both routes authenticate against the same known_hosts entry. Never learn a new
// host key from an IP that may belong to somebody else on another Wi-Fi network.
import {isIPv4} from "node:net"
export const defaultTarget='lbzpi@lbzpi'
export function validTarget(target){
  return typeof target==='string' && target.length<=255 && /^[a-zA-Z0-9_][\w.-]*@[a-zA-Z0-9][\w.-]*$/.test(target)
}
export function routes(address=process.env.TELEMONO_TEST_LAN_IP,target=defaultTarget){
  if(!validTarget(target))throw Error('SSH host')
  let local=true
  return {
    next(){
      const lan=local && target===defaultTarget && isIPv4(address)
      local=!local
      return {
        name:lan?'局域网':'主机名',
        args:['-T','-o','BatchMode=yes','-o','StrictHostKeyChecking=yes','-o','UpdateHostKeys=no',
          ...(target===defaultTarget?['-o','HostKeyAlias=lbzpi']:[]),'-o','ServerAliveInterval=5','-o','ServerAliveCountMax=2',
          '-o','ForwardAgent=no','-o','ForwardX11=no','-o','ConnectTimeout='+(lan?2:7),
          ...(lan?['-o','HostName='+address]:[])]
      }
    },
    connected(){local=true}
  }
}
