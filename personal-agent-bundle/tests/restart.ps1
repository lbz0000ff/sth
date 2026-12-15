param(
    [switch]$OpenBrowser,
    [switch]$StartOnly,
    [ValidateRange(1, 65535)][int]$Port,
    [string]$Config
)

$ErrorActionPreference = 'Stop'
$root = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..\..')).Path
$node = (Get-Command node.exe).Source
if ($Config) { $env:PERSONAL_AGENT_CONFIG = (Resolve-Path -LiteralPath $Config).Path }
$json = & $node (Join-Path $root 'personal-agent-config.mjs') --print
if ($LASTEXITCODE) { throw 'Could not read the personal agent deployment config' }
$deployment = $json | ConvertFrom-Json
$agentHome = $deployment.dshHome
$source = $deployment.dshSource
$listenHost = $deployment.web.host
if (!$PSBoundParameters.ContainsKey('Port')) { $Port = $deployment.web.port }
if (-not (Test-Path -LiteralPath (Join-Path $source 'apps/cli/lib/bin.js') -PathType Leaf) -and
    -not (Test-Path -LiteralPath (Join-Path $source 'apps/cli/src/bin.ts') -PathType Leaf)) { throw 'DSH CLI checkout or built entry is missing' }
[IO.Directory]::CreateDirectory($agentHome) | Out-Null
[IO.Directory]::CreateDirectory($deployment.workspace) | Out-Null
$pidFile = Join-Path $agentHome "web-$Port.pid"
$listener = @(Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction SilentlyContinue)
if ($listener.Count -gt 1) { throw "Multiple processes are bound to port $Port" }
if ($listener.Count -eq 1) {
    if ($StartOnly) { throw "Port $Port is already in use. No process was stopped." }
    $processId = $listener[0].OwningProcess
    $owner = Get-CimInstance Win32_Process -Filter "ProcessId = $processId"
    $recordedId = Get-Content -LiteralPath $pidFile -ErrorAction SilentlyContinue
$commandPattern = 'apps[/\\]cli[/\\](?:src[/\\]bin\.ts|lib[/\\]bin\.js)\s+web\s+--host\s+' + [regex]::Escape($listenHost) + '\s+--port\s+' + $Port + '\b'
    if ($owner.Name -ne 'node.exe' -or
        $owner.CommandLine -notmatch $commandPattern -or
        $recordedId -ne "$processId") {
        throw "Port $Port is not owned by the personal DSH launcher"
    }
    Stop-Process -Id $processId
    (Get-Process -Id $processId -ErrorAction SilentlyContinue) | Wait-Process -Timeout 10
}
$env:DSH_HOME = $agentHome
$env:DSH_PERSONAL_WORKSPACE = $deployment.workspace
[string[]]$cliArgs = if ($deployment.cliArgs) { @($deployment.cliArgs) } else { @('--import','tsx/esm','apps/cli/src/bin.ts') }
[string[]]$arguments = $cliArgs + @('web','--host',$listenHost,'--port',"$Port")
if ($deployment.web.publicUrl) { $arguments += @('--public-url', $deployment.web.publicUrl) }
if (-not $OpenBrowser) { $arguments += '--no-open' }
$server = Start-Process -FilePath $node -ArgumentList $arguments -WorkingDirectory $source -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $agentHome 'web.stdout.log') -RedirectStandardError (Join-Path $agentHome 'web.stderr.log')
$server.Id | Set-Content -LiteralPath $pidFile
"Personal DSH PID $($server.Id) on ${listenHost}:$Port"
