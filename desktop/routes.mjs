// Both routes authenticate against the same known_hosts entry. Never learn a new
// host key from an IP that may belong to somebody else on another Wi-Fi network.
export function routes(){
  let local=true
  return {
    next(){
      const lan=local
      local=!local
      return {
        name:lan?'局域网':'主机名',
        args:['-T','-o','BatchMode=yes','-o','StrictHostKeyChecking=yes','-o','UpdateHostKeys=no',
          '-o','HostKeyAlias=lbzpi','-o','ServerAliveInterval=5','-o','ServerAliveCountMax=2',
          '-o','ForwardAgent=no','-o','ForwardX11=no','-o','ConnectTimeout='+(lan?2:7),
          ...(lan?['-o','HostName=192.168.0.105']:[])]
      }
    },
    connected(){local=true}
  }
}
