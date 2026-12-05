[CmdletBinding()]
param(
    [string]$AndroidJar,
    [string]$BuildTools,
    [string]$Jdk
)
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$kit = Join-Path $env:LOCALAPPDATA 'DailyServingBuild'
$sdk = if ($env:ANDROID_HOME) { $env:ANDROID_HOME } else { $env:ANDROID_SDK_ROOT }
if (!$AndroidJar) {
    $AndroidJar = if ($sdk) { Join-Path $sdk 'platforms/android-35/android.jar' } else { Join-Path $kit 'android-35/android.jar' }
}
if (!$BuildTools) {
    $BuildTools = if ($sdk) { Join-Path $sdk 'build-tools/35.0.0' } else { Join-Path $kit 'android-15' }
}
if (!$Jdk) {
    $portable = Get-ChildItem -Path $kit -Filter 'jdk17*' -Directory -ErrorAction SilentlyContinue | Select-Object -First 1
    $Jdk = if ($portable) { $portable.FullName } else { $env:JAVA_HOME }
}
if (!(Test-Path -LiteralPath $AndroidJar) -or !(Test-Path -LiteralPath (Join-Path $BuildTools 'apksigner.bat')) -or !$Jdk) {
    throw 'Install JDK 17, Android SDK Platform 35 and Build Tools 35.0.0. Pass -AndroidJar, -BuildTools and -Jdk or set ANDROID_HOME and JAVA_HOME.'
}
if (!(Test-Path -LiteralPath (Join-Path $root 'www/index.html'))) { throw 'Missing shared app entry: www/index.html' }
$env:JAVA_HOME = $Jdk
$env:PATH = (Join-Path $Jdk 'bin') + ';' + $env:PATH
$out = Join-Path $root 'releases'
$temp = Join-Path ([System.IO.Path]::GetTempPath()) ("dailyserving-apk-" + [guid]::NewGuid().ToString('N'))
$classes = Join-Path $temp 'classes'
$dex = Join-Path $temp 'dex'
$null = New-Item -ItemType Directory -Force -Path $out,$classes,$dex
$unsigned = Join-Path $temp 'unsigned.apk'
$aligned = Join-Path $temp 'aligned.apk'
$signed = Join-Path $temp 'DailyServing-debug.apk'
$jar = Join-Path $temp 'main.jar'
$manifest = Join-Path $root 'android/AndroidManifest.xml'
$src = (Get-ChildItem (Join-Path $root 'android/src/ca/dailyserving/app/*.java')).FullName
$keyDir = Join-Path ([Environment]::GetFolderPath('UserProfile')) '.android'
$null = New-Item -ItemType Directory -Force -Path $keyDir
$keystore = Join-Path $keyDir 'dailyserving-debug.keystore'

function CheckResult([string]$name) {
    if ($LASTEXITCODE -ne 0) { throw "$name failed (exit $LASTEXITCODE)." }
}
& javac.exe --release 8 -cp $AndroidJar -d $classes $src
CheckResult 'javac'
& jar.exe cf $jar -C $classes .
CheckResult 'jar'
& (Join-Path $BuildTools 'd8.bat') --min-api 26 --lib $AndroidJar --output $dex $jar
CheckResult 'd8'
& (Join-Path $BuildTools 'aapt.exe') package -f -M $manifest -S (Join-Path $root 'android/res') -A (Join-Path $root 'www') -I $AndroidJar -F $unsigned
CheckResult 'aapt'
$readerAssets = Join-Path $dex 'assets'
$null = New-Item -ItemType Directory -Path $readerAssets
Copy-Item -LiteralPath (Join-Path $root 'extension/watcard-page.js') -Destination $readerAssets
Push-Location -LiteralPath $dex
try {
    & (Join-Path $BuildTools 'aapt.exe') add $unsigned 'classes.dex' 'assets/watcard-page.js'
    CheckResult 'aapt add'
} finally { Pop-Location }
& (Join-Path $BuildTools 'zipalign.exe') -f 4 $unsigned $aligned
CheckResult 'zipalign'
if (!(Test-Path -LiteralPath $keystore)) {
    & keytool.exe -genkeypair -keystore $keystore -storetype JKS -alias dailyserving -keyalg RSA -keysize 2048 -validity 10000 -storepass android -keypass android -dname 'CN=DailyServing Local Demo'
    CheckResult 'keytool'
}
& (Join-Path $BuildTools 'apksigner.bat') sign --ks $keystore --ks-key-alias dailyserving --ks-pass pass:android --key-pass pass:android --out $signed $aligned
CheckResult 'apksigner sign'
& (Join-Path $BuildTools 'apksigner.bat') verify --verbose $signed
CheckResult 'apksigner verify'
$artifact = Join-Path $out 'DailyServing-debug.apk'
Copy-Item -LiteralPath $signed -Destination $artifact -Force
Write-Host "Signed Android demo: $artifact"
