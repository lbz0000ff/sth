param([string]$ConfigPath)
$ErrorActionPreference='Stop'
if(!$PSBoundParameters.ContainsKey('ConfigPath')){
  $ConfigPath=if($env:PERSONAL_AGENT_CONFIG){$env:PERSONAL_AGENT_CONFIG}else{'E:\something\.personal-agent.local.json'}
}
$config=$ConfigPath
$node=(Get-Command node.exe -ErrorAction SilentlyContinue).Source
$target=Join-Path $env:LOCALAPPDATA 'Programs\Telemono'
if(Test-Path $target){throw 'Telemono already installed. Exit and move the old installation before reinstalling.'}
Copy-Item -LiteralPath "$PSScriptRoot/runtime" -Destination $target -Recurse
[IO.File]::WriteAllText("$target/resources/local.json",(@{config=$config;node=$node}|ConvertTo-Json))
$link=(New-Object -ComObject WScript.Shell).CreateShortcut((Join-Path ([Environment]::GetFolderPath('Programs')) 'Telemono.lnk'))
$link.TargetPath="$target/Telemono.exe"
$link.WorkingDirectory=$target
$link.Save()
Write-Output 'Installed. Open Telemono from Start.'

