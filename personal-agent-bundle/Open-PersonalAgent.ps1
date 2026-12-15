param([switch]$CheckOnly)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$raw = & node.exe (Join-Path $root 'personal-agent-config.mjs') --print
if ($LASTEXITCODE) { throw 'Could not read deployment configuration.' }
$config = $raw | ConvertFrom-Json
$address = [IPAddress]::Parse($config.web.host)
if (-not [IPAddress]::IsLoopback($address)) { throw 'This launcher only opens a local loopback address.' }
$port = $config.web.port
$listener = @(Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue)
if (!$listener.Count) {
    if ($CheckOnly) { throw 'Personal DSH is not running.' }
    & (Join-Path $PSScriptRoot 'tests\restart.ps1') -StartOnly -OpenBrowser
    return
}
$processId = Get-Content -LiteralPath (Join-Path $config.dshHome "web-$port.pid") -ErrorAction Stop
if ($listener.Count -ne 1 -or $listener[0].OwningProcess -ne [int]$processId -or [IPAddress]$listener[0].LocalAddress -ne $address) {
    throw 'This listener does not match the personal DSH launcher.'
}
$owner = Get-CimInstance Win32_Process -Filter "ProcessId = $([int]$processId)"
if ($owner.Name -ne 'node.exe' -or $owner.CommandLine -notmatch 'apps[/\\]cli[/\\]src[/\\]bin\.ts\s+web\s') {
    throw 'The recorded process does not match DSH.'
}
$log = Join-Path $config.dshHome 'web.stdout.log'
$entry = Select-String -LiteralPath $log -Pattern '^dsh web: (https?://\S+)' | Select-Object -Last 1
if (!$entry) { throw 'No startup URL yet. Wait for DSH to finish starting.' }
$url = [uri]$entry.Matches[0].Groups[1].Value
if ($url.Scheme -ne 'http' -or $url.UserInfo -or $url.AbsolutePath -ne '/' -or
    $url.Port -ne $port -or $url.HostNameType -notin 'IPv4','IPv6' -or
    [IPAddress]::Parse($url.DnsSafeHost) -ne $address) {
    throw 'The startup URL does not match this local instance.'
}
if ($CheckOnly) { Write-Output "Personal DSH is ready on port $port."; return }
# Open the interactive browser without printing the private sign-in link.
Start-Process -FilePath $url.AbsoluteUri
