# build-win-audio.ps1: builds the app-sound helper (native/win-audio) for x64 and arm64 into
# build/win-audio/<arch>/, with the visual studio installed on this machine (its own vcvarsall
# sets up each compiler). electron-builder puts the matching one next to the app
$ErrorActionPreference = 'Stop'
$vswhere = Join-Path ${env:ProgramFiles(x86)} 'Microsoft Visual Studio\Installer\vswhere.exe'
$vs = & $vswhere -latest -products '*' -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath
if (-not $vs) { throw 'no visual studio with the c++ tools found' }
$vcvars = Join-Path $vs 'VC\Auxiliary\Build\vcvarsall.bat'

foreach ($t in @(@{ arch = 'x64'; vc = 'x64' }, @{ arch = 'arm64'; vc = 'amd64_arm64' })) {
  $out = "build\win-audio\$($t.arch)"
  $obj = "build\obj-$($t.arch)"
  New-Item -ItemType Directory -Force $out, $obj | Out-Null
  # (a batch file: vcvarsall sets the environment of the shell that calls it)
  $bat = Join-Path $obj 'build.cmd'
  @(
    '@echo off'
    "call `"$vcvars`" $($t.vc) >nul || exit /b 1"
    "cl /nologo /O2 /EHsc /std:c++17 /W3 /MT /guard:cf /DUNICODE /D_UNICODE native\win-audio\jollyboat-audio.cpp /Fo$obj\ /Fe:$out\jollyboat-audio.exe /link /guard:cf ole32.lib mmdevapi.lib shell32.lib"
  ) | Set-Content -Encoding ascii $bat
  cmd /c $bat
  if ($LASTEXITCODE) { throw "helper build failed ($($t.arch))" }
}
