param([Parameter(Mandatory=$true)][string]$SdkDir)
$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
$core=Join-Path $SdkDir 'Microsoft.Web.WebView2.Core.dll'
$forms=Join-Path $SdkDir 'Microsoft.Web.WebView2.WinForms.dll'
$loader=Join-Path $SdkDir 'WebView2Loader.dll'
foreach($f in $core,$forms,$loader){if(!(Test-Path -LiteralPath $f -PathType Leaf)){throw "Missing $f"}}
& "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:winexe /platform:x64 /optimize+ "/out:$root\Cutline.exe" "/reference:$core" "/reference:$forms" /reference:System.Windows.Forms.dll /reference:System.Drawing.dll "$PSScriptRoot\Cutline.cs"
if($LASTEXITCODE){throw "C# compiler failed"}
Copy-Item -LiteralPath $core,$forms -Destination $root -Force
$runtime=Join-Path $root 'runtimes\win-x64\native'
New-Item -ItemType Directory -Path $runtime -Force | Out-Null
Copy-Item -LiteralPath $loader -Destination $runtime -Force
