param(
    [Parameter(Mandatory=$true)][string]$NodeLicense,
    [string]$Output = (Join-Path (Get-Location) 'unfeal-trading-ai.exe')
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$node = (Get-Command node.exe).Source
$version = & $node --input-type=module -e "import {installedVersion} from './app-release.mjs'; console.log(installedVersion)"
if ($LASTEXITCODE -ne 0 -or $version -notmatch '^\d+\.\d+\.\d+$') { throw 'Invalid app version.' }
$stage = Join-Path ([IO.Path]::GetTempPath()) ('unfeal-build-' + [Guid]::NewGuid())
$payload = Join-Path $stage 'payload'
New-Item -ItemType Directory -Path $payload | Out-Null
Get-ChildItem -LiteralPath $root -File | Where-Object {
    $_.Extension -in '.html','.mjs','.css','.png','.webmanifest' -and $_.Name -ne 'create-bot-wallet.mjs'
} | Copy-Item -Destination $payload
Copy-Item -LiteralPath $node -Destination (Join-Path $payload 'node.exe')
Copy-Item -LiteralPath $NodeLicense -Destination (Join-Path $payload 'NODE-LICENSE.txt')
$zip = Join-Path $stage 'payload.zip'
Add-Type -AssemblyName System.IO.Compression.FileSystem
[IO.Compression.ZipFile]::CreateFromDirectory($payload, $zip)
$info = Join-Path $stage 'AssemblyInfo.cs'
@"
using System.Reflection;
[assembly: AssemblyTitle("UNFEAL Trading AI")]
[assembly: AssemblyProduct("UNFEAL Trading AI")]
[assembly: AssemblyVersion("$version.0")]
[assembly: AssemblyFileVersion("$version.0")]
"@ | Set-Content -LiteralPath $info -Encoding ascii
$compiler = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
& $compiler /nologo /target:exe /platform:x64 /optimize+ /reference:System.IO.Compression.dll /reference:System.IO.Compression.FileSystem.dll "/resource:$zip,UnfealPayload" "/out:$Output" (Join-Path $PSScriptRoot 'Launcher.cs') $info
if ($LASTEXITCODE -ne 0) { throw 'Windows build failed.' }
