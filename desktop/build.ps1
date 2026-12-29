param([string]$Electron="$PSScriptRoot/node_modules/electron/dist")
$ErrorActionPreference='Stop'
$stage=Join-Path $PSScriptRoot ('out/'+[guid]::NewGuid())
$app=Join-Path $stage 'runtime/resources/app'
New-Item -ItemType Directory -Path $app -Force | Out-Null
foreach($file in Get-ChildItem -LiteralPath $Electron){
  if($file.Name -ne 'resources'){Copy-Item -LiteralPath $file.FullName -Destination "$stage/runtime" -Recurse}
}
Rename-Item -LiteralPath "$stage/runtime/electron.exe" -NewName Telemono.exe
foreach($name in 'main.mjs','task-notices.mjs','archive.mjs','settings.html','settings.js','settings.cjs','diagnose.mjs','setup.mjs','core-link.mjs','pi.mjs','routes.mjs','core.html','core.css','core-ui.js','core-preload.cjs','service.mjs','preload.cjs','icon.png','package.json','window.css','start.html'){
  Copy-Item -LiteralPath "$PSScriptRoot/$name" -Destination $app
}
New-Item -ItemType Directory "$stage/runtime/resources/protocol" | Out-Null
New-Item -ItemType Directory "$stage/runtime/resources/core" | Out-Null
foreach($name in 'device.mjs','device-relay.mjs'){
  Copy-Item "$PSScriptRoot/../core/$name" "$stage/runtime/resources/core"
}
Copy-Item "$PSScriptRoot/../protocol/client.mjs" "$stage/runtime/resources/protocol"
Copy-Item "$PSScriptRoot/../personal-agent-config.mjs" "$stage/runtime/resources"
Copy-Item "$PSScriptRoot/install.ps1","$PSScriptRoot/Install.cmd" $stage
Add-Type -AssemblyName System.IO.Compression.FileSystem
$version=(Get-Content "$PSScriptRoot/package.json" -Raw | ConvertFrom-Json).version
$zip="$PSScriptRoot/out/telemono-desktop-$version-win-x64.zip"
if(Test-Path -LiteralPath $zip){$zip="$stage.zip"}
[IO.Compression.ZipFile]::CreateFromDirectory($stage,$zip,[IO.Compression.CompressionLevel]::Fastest,$false)
Write-Output $zip




