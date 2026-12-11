param(
    [switch]$OpenBrowser,
    [ValidateRange(1, 65535)][int]$Port = 4381
)

$ErrorActionPreference = 'Stop'
$root = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..\..')).Path
$agentHome = Join-Path $root 'personal-agent-home'
$source = Join-Path $root 'deepseek-harness'
$pidFile = Join-Path $agentHome "web-$Port.pid"
$listener = @(Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction SilentlyContinue)
if ($listener.Count -gt 1) { throw "Multiple processes are bound to port $Port" }
if ($listener.Count -eq 1) {
    $processId = $listener[0].OwningProcess
    $owner = Get-CimInstance Win32_Process -Filter "ProcessId = $processId"
    $recordedId = Get-Content -LiteralPath $pidFile -ErrorAction SilentlyContinue
    if ($listener[0].LocalAddress -ne '127.0.0.1' -or $owner.Name -ne 'node.exe' -or
        $owner.CommandLine -notmatch ('apps[/\\]cli[/\\]src[/\\]bin\.ts\s+web\s+--host\s+127\.0\.0\.1\s+--port\s+' + $Port + '\b') -or
        $recordedId -ne "$processId") {
        throw "Port $Port is not owned by the personal DSH launcher"
    }
    Stop-Process -Id $processId
    (Get-Process -Id $processId -ErrorAction SilentlyContinue) | Wait-Process -Timeout 10
}
$env:DSH_HOME = $agentHome
$node = (Get-Command node.exe).Source
$arguments = @('--import','tsx/esm','apps/cli/src/bin.ts','web','--host','127.0.0.1','--port',$Port)
if (-not $OpenBrowser) { $arguments += '--no-open' }
$server = Start-Process -FilePath $node -ArgumentList $arguments -WorkingDirectory $source -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $agentHome 'web.stdout.log') -RedirectStandardError (Join-Path $agentHome 'web.stderr.log')
$server.Id | Set-Content -LiteralPath $pidFile
"Personal DSH PID $($server.Id) on 127.0.0.1:$Port"
