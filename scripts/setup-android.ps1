# Installs a CLI-only Android toolchain. Safe to re-run.
# WARNING: Google's 'android' CLI records license acceptance without prompting. Read
# https://developer.android.com/studio/terms first, then pass -IAcceptSdkLicense.
param(
  [string]$SdkRoot = "$env:USERPROFILE\Android\Sdk",
  [switch]$IAcceptSdkLicense
)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

$jdk = Get-ChildItem 'C:\Program Files\Microsoft' -Filter 'jdk-21*' -ErrorAction SilentlyContinue |
  Sort-Object Name -Descending | Select-Object -First 1
if (-not $jdk) { throw 'JDK 21 not found. Run: winget install --id Microsoft.OpenJDK.21 -e' }
$env:JAVA_HOME = $jdk.FullName
$env:ANDROID_HOME = $SdkRoot

$androidCli = Join-Path $SdkRoot 'cmdline-tools\latest\bin\android.exe'
if (-not (Test-Path $androidCli)) {
  $zipName = 'commandlinetools-win-17093898_latest.zip'
  $sha1 = '967ec3b35648fec8bb5720e2745b04073767a1ce'
  $work = Join-Path ([IO.Path]::GetTempPath()) ('cmdline-tools-' + [guid]::NewGuid())
  New-Item -ItemType Directory -Force $work | Out-Null
  $zip = Join-Path $work $zipName
  Invoke-WebRequest "https://dl.google.com/android/repository/$zipName" -OutFile $zip -UseBasicParsing
  if ((Get-FileHash $zip -Algorithm SHA1).Hash -ne $sha1) { throw 'Checksum mismatch for command-line tools.' }
  Expand-Archive $zip -DestinationPath $work
  New-Item -ItemType Directory -Force (Join-Path $SdkRoot 'cmdline-tools') | Out-Null
  Move-Item (Join-Path $work 'cmdline-tools') (Join-Path $SdkRoot 'cmdline-tools\latest')
}
Write-Output "SDK tools ready: $androidCli"

if ($IAcceptSdkLicense) {
  & $androidCli --no-metrics "--sdk=$SdkRoot" sdk install 'platform-tools' 'platforms/android-37.0' 'build-tools/36.0.0'
  if ($LASTEXITCODE -ne 0) { throw 'SDK install failed.' }
  # The CLI can exit 0 with packages missing, so check the result.
  foreach ($p in 'platform-tools\adb.exe', 'platforms\android-37.0\android.jar', 'build-tools\36.0.0\aapt2.exe') {
    if (-not (Test-Path (Join-Path $SdkRoot $p))) { throw "Missing after install: $p" }
  }
  Write-Output 'Android SDK packages installed.'
} else {
  Write-Output 'Next: read https://developer.android.com/studio/terms, then re-run with -IAcceptSdkLicense.'
}
