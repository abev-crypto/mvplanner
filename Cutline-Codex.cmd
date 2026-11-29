@echo off
setlocal
cd /d "%~dp0"
set "CUTLINE_CHECK=%~1"
powershell.exe -NoProfile -Command "$ErrorActionPreference='Stop'; $cli=(Get-Command codex.exe,codex.cmd -ErrorAction SilentlyContinue | Select-Object -First 1).Source; if (-not $cli) { $cli=(Get-ChildItem (Join-Path $env:USERPROFILE 'AppData\Local\OpenAI\Codex\bin\*\codex.exe') -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | Select-Object -First 1).FullName }; if (-not $cli) { throw 'Codex CLI was not found.' }; $port=47831; if ($env:PORT) { $port=[int]$env:PORT }; $config='mcp_servers.cutline.url='+[char]39+'http://127.0.0.1:'+$port+'/mcp'+[char]39; if ($env:CUTLINE_CHECK -eq '--check') { & $cli -c $config mcp get cutline --json } else { & $cli -c $config }; exit $LASTEXITCODE"
if errorlevel 1 if not "%~1"=="--check" pause
