param([string]$Tools='D:\Code\LiuShengAndroid')
$ErrorActionPreference='Stop'
$env:JAVA_HOME="$Tools/jdk"
$bin="$Tools/sdk/build-tools/35.0.0"
$jar="$Tools/sdk/platforms/android-35/android.jar"
$out=Join-Path $PSScriptRoot ('out/'+[guid]::NewGuid())
New-Item -ItemType Directory "$out/res/drawable","$out/classes" | Out-Null
Copy-Item "$PSScriptRoot/icon.png" "$out/res/drawable"
function Invoke-BuildTool($tool){ & $tool @args; if($LASTEXITCODE){throw "$tool failed"} }
Invoke-BuildTool "$bin/aapt2.exe" compile --dir "$out/res" -o "$out/res.zip"
Invoke-BuildTool "$bin/aapt2.exe" link -I $jar --manifest "$PSScriptRoot/AndroidManifest.xml" -o "$out/app.apk" "$out/res.zip"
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
 $apk="$PSScriptRoot/out/Telemono-debug.apk"
 Invoke-BuildTool "$bin/apksigner.bat" sign --ks $key --ks-pass env:LS_KEY_PASS --out $apk "$out/aligned.apk"
 Invoke-BuildTool "$bin/apksigner.bat" verify --verbose $apk
}finally{Remove-Item Env:LS_KEY_PASS}


