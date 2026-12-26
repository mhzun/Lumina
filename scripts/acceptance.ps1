# Lumina 自动验收（Windows）。等价于 scripts/acceptance.sh，逐条跑 DoD 并写 acceptance-report.md / .json。
#   powershell -ExecutionPolicy Bypass -File scripts\acceptance.ps1
#   powershell -ExecutionPolicy Bypass -File scripts\acceptance.ps1 --only=browser-flow,glass-strength
#   powershell -ExecutionPolicy Bypass -File scripts\acceptance.ps1 --force
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

# Node 装在默认位置但当前会话 PATH 里可能没有
if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  $nodeDir = 'C:\Program Files\nodejs'
  if (Test-Path $nodeDir) { $env:PATH = "$nodeDir;$env:PATH" }
}

node scripts/acceptance.mjs @args
exit $LASTEXITCODE
