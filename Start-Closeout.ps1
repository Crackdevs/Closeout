$ErrorActionPreference = 'Stop'
Push-Location -LiteralPath $PSScriptRoot
try {
  $Node = (Get-Command node.exe -ErrorAction Stop).Source
  $Version = [version](& $Node -p "process.versions.node")
  if ($Version.Major -ne 24 -or $Version.Minor -lt 2) {
    throw 'Use the Node.js 24.x line, version 24.2 or newer.'
  }
  if (-not (Test-Path -LiteralPath 'node_modules/vite/bin/vite.js')) {
    if (-not (Get-Command npm.cmd -ErrorAction SilentlyContinue)) {
      throw 'Install Node.js 24.x with npm, open PowerShell again and retry.'
    }
    npm.cmd ci --no-audit --no-fund
    if ($LASTEXITCODE -ne 0) { throw 'The clean install failed.' }
  }
  & $Node node_modules/vite/bin/vite.js build
  if ($LASTEXITCODE -ne 0) { throw 'The browser build failed.' }
  & $Node agent/server.ts
  if ($LASTEXITCODE -ne 0) { throw 'The local agent stopped.' }
} finally {
  Pop-Location
}
