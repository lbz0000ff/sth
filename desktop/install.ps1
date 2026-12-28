param([string]$ConfigPath,[switch]$IsolatedTest)
$ErrorActionPreference='Stop'
if($IsolatedTest){
  $parent=Join-Path ([IO.Path]::GetTempPath()) ('telemono-install-'+[guid]::NewGuid())
  $programs=$parent
} else {
  $parent=Join-Path $env:LOCALAPPDATA 'Programs'
  $programs=[Environment]::GetFolderPath('Programs')
}
New-Item -ItemType Directory -Path $parent -Force | Out-Null
$target=Join-Path $parent 'Telemono'
if($IsolatedTest){
  New-Item -ItemType Directory -Path "$target/resources/app" | Out-Null
  '{"name":"telemono-desktop","version":"0.6.0"}' | Set-Content "$target/resources/app/package.json"
  '{"config":"test-only.json"}' | Set-Content "$target/resources/local.json"
}
$upgrading=Test-Path -LiteralPath $target
$node=(Get-Command node.exe -ErrorAction SilentlyContinue).Source
if(!$PSBoundParameters.ContainsKey('ConfigPath')){
  $ConfigPath=if($env:PERSONAL_AGENT_CONFIG){$env:PERSONAL_AGENT_CONFIG}else{'E:\something\.personal-agent.local.json'}
}
if($upgrading){
  $old=Get-Item -LiteralPath $target
  if($old.Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'Unexpected installation link'}
  $meta=Get-Content -LiteralPath "$target/resources/app/package.json" -Encoding UTF8 -Raw | ConvertFrom-Json
  if($meta.name -ne 'telemono-desktop'){throw 'Unrecognized installation'}
  if(!$IsolatedTest -and (Get-Process -Name Telemono -ErrorAction SilentlyContinue)){throw 'Exit Telemono from the tray before updating.'}
  if(Test-Path -LiteralPath "$target/resources/local.json"){
    $local=Get-Content -LiteralPath "$target/resources/local.json" -Encoding UTF8 -Raw | ConvertFrom-Json
    if(!$PSBoundParameters.ContainsKey('ConfigPath') -and $local.config){$ConfigPath=$local.config}
    if($local.node -and (Test-Path -LiteralPath $local.node -PathType Leaf)){$node=$local.node}
  }
}
$source=Join-Path $PSScriptRoot 'runtime'
$meta=Get-Content -LiteralPath "$source/resources/app/package.json" -Encoding UTF8 -Raw | ConvertFrom-Json
if($meta.name -ne 'telemono-desktop'){throw 'Invalid package'}
$nonce=[guid]::NewGuid().ToString('N')
$stage=Join-Path $parent "Telemono-stage-$nonce"
$backup=Join-Path $parent "Telemono-previous-$nonce"
Copy-Item -LiteralPath $source -Destination $stage -Recurse
foreach($file in 'Telemono.exe','resources/app/main.mjs','resources/app/routes.mjs','resources/core/device.mjs','resources/core/device-relay.mjs','resources/protocol/client.mjs'){
  if(!(Test-Path -LiteralPath (Join-Path $stage $file) -PathType Leaf)){throw "Missing $file"}
}
[IO.File]::WriteAllText("$stage/resources/local.json",(@{config=$ConfigPath;node=$node}|ConvertTo-Json))
$activated=$false
if($upgrading){Rename-Item -LiteralPath $target -NewName (Split-Path $backup -Leaf)}
try {
  Rename-Item -LiteralPath $stage -NewName 'Telemono'
  $activated=$true
  $link=(New-Object -ComObject WScript.Shell).CreateShortcut((Join-Path $programs 'Telemono.lnk'))
  $link.TargetPath="$target/Telemono.exe"
  $link.WorkingDirectory=$target
  $link.Save()
} catch {
  if($activated){Rename-Item -LiteralPath $target -NewName "Telemono-failed-$nonce"}
  if($upgrading){Rename-Item -LiteralPath $backup -NewName 'Telemono'}
  throw
}
if($upgrading){Write-Output "Previous version saved at $backup"}
if($IsolatedTest){
  $saved=Get-Content "$target/resources/local.json" -Raw | ConvertFrom-Json
  if($saved.config -ne 'test-only.json' -or !(Test-Path "$backup/resources/app/package.json")){throw 'Upgrade test failed'}
  Write-Output 'PASS preserved settings, backup and isolated shortcut'
}else{Write-Output 'Installed. Open Telemono from Start.'}
