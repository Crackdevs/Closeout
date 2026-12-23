param([Parameter(Mandatory=$true)][int]$Owner)
$ErrorActionPreference = 'Stop'
$clock = [System.Diagnostics.Stopwatch]::StartNew()
$process = Get-Process -Id $Owner
$rows = [System.Collections.Generic.List[object]]::new()
while (-not $process.HasExited -and $clock.Elapsed.TotalSeconds -lt 335) {
    # Never collect names, addresses or local ports in the saved observations.
    $endpoints = @(Get-NetTCPConnection -OwningProcess $Owner -State Established -ErrorAction SilentlyContinue |
        Select-Object -ExpandProperty RemotePort | Sort-Object)
    $rows.Add(@{ms = $clock.ElapsedMilliseconds; remotePorts = $endpoints})
    Start-Sleep -Milliseconds 500
}
ConvertTo-Json -InputObject $rows -Compress -Depth 4
