# Exercise a throwaway Core built by core/pi-fixture.mjs. Never open the personal profile.
param([Parameter(Mandatory)][ValidatePattern('^/tmp/telemono-check-[a-zA-Z0-9]+$')][string]$Fixture,
      [Parameter(Mandatory)][string]$Executable)
$ErrorActionPreference='Stop'
$test=Join-Path $env:TEMP ('telemono-full-'+[guid]::NewGuid())
New-Item -ItemType Directory "$test/design-preview" | Out-Null
$oldHome=$env:TELEMONO_TEST_HOME
$oldFixture=$env:TELEMONO_FULL_TEST
try {
  $env:TELEMONO_TEST_HOME=$test
  $env:TELEMONO_FULL_TEST=$Fixture
  $p=Start-Process -FilePath $Executable -WindowStyle Hidden -Wait -PassThru
  if($p.ExitCode){throw "Hidden client failed ($($p.ExitCode))"}
  $result=Get-Content "$test/desktop-metrics.json" -Raw | ConvertFrom-Json
  if(!$result.tooltip -or !$result.throttled){throw 'Desktop integration failed'}
  $result
  Write-Output $test
} finally {
  $env:TELEMONO_TEST_HOME=$oldHome
  $env:TELEMONO_FULL_TEST=$oldFixture
}
