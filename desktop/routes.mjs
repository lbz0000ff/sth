// Both routes authenticate against the same known_hosts entry. Never learn a new
// host key from an IP that may belong to somebody else on another Wi-Fi network.
import {isIPv4} from "node:net"
export function routes(address=process.env.TELEMONO_TEST_LAN_IP){
  let local=true
  return {
    next(){
      const lan=local && isIPv4(address)
      local=!local
      return {
        name:lan?'局域网':'主机名',
        args:['-T','-o','BatchMode=yes','-o','StrictHostKeyChecking=yes','-o','UpdateHostKeys=no',
          '-o','HostKeyAlias=lbzpi','-o','ServerAliveInterval=5','-o','ServerAliveCountMax=2',
          '-o','ForwardAgent=no','-o','ForwardX11=no','-o','ConnectTimeout='+(lan?2:7),
          ...(lan?['-o','HostName='+address]:[])]
      }
    },
    connected(){local=true}
  }
}
