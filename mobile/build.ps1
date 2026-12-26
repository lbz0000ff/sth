param([string]$Tools='D:\Code\LiuShengAndroid',[string]$LanCertificate)
$ErrorActionPreference='Stop'
$env:JAVA_HOME="$Tools/jdk"
$bin="$Tools/sdk/build-tools/35.0.0"
$jar="$Tools/sdk/platforms/android-35/android.jar"
$out=Join-Path $PSScriptRoot ('out/'+[guid]::NewGuid())
New-Item -ItemType Directory "$out/res/drawable","$out/classes" | Out-Null
Copy-Item "$PSScriptRoot/icon.png" "$out/res/drawable"
$manifest="$PSScriptRoot/AndroidManifest.xml"
if($LanCertificate){
  $pem=Get-Content -LiteralPath $LanCertificate -Raw
  if($pem -cnotmatch '\A-----BEGIN CERTIFICATE-----\s+[A-Za-z0-9+/=\s]+-----END CERTIFICATE-----\s*\z'){throw 'Expected one public PEM certificate'}
  New-Item -ItemType Directory "$out/res/raw","$out/res/xml" | Out-Null
  Set-Content "$out/res/raw/telemono_lan.pem" $pem -Encoding ascii
  @'
<network-security-config>
  <base-config cleartextTrafficPermitted="false"><trust-anchors><certificates src="system"/></trust-anchors></base-config>
  <domain-config cleartextTrafficPermitted="false">
    <domain includeSubdomains="false">192.168.0.105</domain>
    <trust-anchors><certificates src="@raw/telemono_lan"/></trust-anchors>
  </domain-config>
</network-security-config>
'@ | Set-Content "$out/res/xml/network_security_config.xml" -Encoding utf8
  (Get-Content $manifest -Raw).Replace('<application ','<application android:networkSecurityConfig="@xml/network_security_config" ') | Set-Content "$out/AndroidManifest.xml" -Encoding utf8
  $manifest="$out/AndroidManifest.xml"
}
function Invoke-BuildTool($tool){ & $tool @args; if($LASTEXITCODE){throw "$tool failed"} }
Invoke-BuildTool "$bin/aapt2.exe" compile --dir "$out/res" -o "$out/res.zip"
Invoke-BuildTool "$bin/aapt2.exe" link -I $jar --manifest $manifest -o "$out/app.apk" "$out/res.zip"
Invoke-BuildTool "$Tools/jdk/bin/javac.exe" -encoding UTF-8 -source 8 -target 8 -bootclasspath "$jar;$bin/core-lambda-stubs.jar" -d "$out/classes" "$PSScriptRoot/Main.java"
Invoke-BuildTool "$Tools/jdk/bin/jar.exe" cf "$out/app.jar" -C "$out/classes" .
Invoke-BuildTool "$bin/d8.bat" --lib $jar --min-api 26 --output $out "$out/app.jar"
Invoke-BuildTool "$Tools/jdk/bin/jar.exe" uf "$out/app.apk" -C $out classes.dex
Invoke-BuildTool "$bin/zipalign.exe" -f 4 "$out/app.apk" "$out/aligned.apk"
$key="$PSScriptRoot/.tools/local.jks"
$env:LS_KEY_PASS='android'
try{
 if(!(Test-Path $key)){
  New-Item -ItemType Directory "$PSScriptRoot/.tools" -Force | Out-Null
  Invoke-BuildTool "$Tools/jdk/bin/keytool.exe" -genkeypair -keystore $key '-storepass:env' LS_KEY_PASS '-keypass:env' LS_KEY_PASS -alias androiddebugkey -keyalg RSA -keysize 2048 -validity 3650 -dname CN=AndroidDebug
 }
 $apk=if($LanCertificate){"$PSScriptRoot/out/Telemono-LAN-debug.apk"}else{"$PSScriptRoot/out/Telemono-debug.apk"}
 Invoke-BuildTool "$bin/apksigner.bat" sign --ks $key --ks-pass env:LS_KEY_PASS --out $apk "$out/aligned.apk"
 Invoke-BuildTool "$bin/apksigner.bat" verify --verbose $apk
}finally{Remove-Item Env:LS_KEY_PASS}


