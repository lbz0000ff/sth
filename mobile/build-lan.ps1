# Build an APK tied to this Pi. Never download the private key.
param([string]$Tools='D:\Code\LiuShengAndroid')
$ErrorActionPreference='Stop'
$hostOptions=@('-o','BatchMode=yes','-o','StrictHostKeyChecking=yes','-o','UpdateHostKeys=no','-o','ConnectTimeout=5','-o','HostKeyAlias=lbzpi')
$target='lbzpi@192.168.0.105'
New-Item -ItemType Directory -Force "$PSScriptRoot/.tools" | Out-Null
$cert="$PSScriptRoot/.tools/lan-public.pem"
$script=(Get-Content "$PSScriptRoot/provision-lan.sh" -Raw).Replace("`r","")
& ssh.exe @hostOptions $target $script
if($LASTEXITCODE){throw 'Pi certificate setup failed'}
& scp.exe -q @hostOptions "${target}:.config/telemono/lan/server.pem" $cert
if($LASTEXITCODE){throw 'Public certificate unavailable'}
& "$PSScriptRoot/build.ps1" -Tools $Tools -LanCertificate $cert
