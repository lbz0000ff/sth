$ErrorActionPreference='Stop'
Push-Location "$PSScriptRoot/.."
try {
  New-Item -ItemType Directory -Force core/out | Out-Null
  $files=@('core/README.md','core/telemono','core/telemono.service','core/index.mjs','core/local.mjs','core/client.mjs','core/boot.mjs','core/adapter.mjs','core/device.mjs','core/device-channel.mjs','core/device-relay.mjs','core/device.test.mjs','core/device-share.test.mjs','core/environment.test.mjs','core/driver.mjs','core/exec-host.mjs','core/exec-host.test.mjs','core/package.json','core/test.mjs','personal-agent-bundle/tests/fixture.mjs','personal-agent-bundle/package.json','personal-agent-bundle/client.js','personal-agent-bundle/icon.svg','personal-agent-bundle/cordis.patch.yml','personal-agent-bundle/locale/zh.json','personal-agent-bundle/locale/en.json')
  foreach($name in 'host','api','runtime','remote','tools','history','rolling','schedules','topics'){$files+="personal-agent-bundle/$name.mjs"}
  $files+=@('protocol/bridge.mjs','protocol/client.mjs','protocol/README.md','plugins/inspect.mjs','plugins/inspect.test.mjs','docs/ARCHITECTURE.md','docs/PI-UPGRADE.md','core/adapter.test.mjs','core/pairing.test.mjs','core/qr.test.mjs','core/check-upstream.mjs')
  $files+='core/ui.mjs'
  foreach($name in 'gateway.mjs','start.mjs','lan.mjs','pairing.mjs','manifest.webmanifest','mobile.js','choice.js','mobile.css','sw.js','icon.png','pair.html'){$files+="mobile/$name"}
  $version=(Get-Content core/package.json -Raw | ConvertFrom-Json).version
  tar.exe -czf "core/out/telemono-core-$version.tgz" @files
  if($LASTEXITCODE){throw 'Archive failed'}
} finally {Pop-Location}


