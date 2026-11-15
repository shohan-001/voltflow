#Requires -Version 5.1
<#
.SYNOPSIS
  Reads serial output at 115200 for up to 8 seconds to capture the ESP32 Device ID.
.DESCRIPTION
  Listens for "Device ID: <12 hex>", validates format, rejects all-zeros,
  saves the clean ID to firmware/.device-id, and prints only the device ID line.
#>

[CmdletBinding()]
param(
    [string]$Port,
    [int]$TimeoutSeconds = 8
)

$ErrorActionPreference = 'Stop'

$repoRoot = (Resolve-Path "$PSScriptRoot\..\..").Path
$targetFile = "$repoRoot\firmware\.device-id"

# Auto-detect port if not provided
if (-not $Port) {
    $cliPath = "C:\Program Files\Arduino IDE\resources\app\lib\backend\resources\arduino-cli.exe"
    if (Get-Command arduino-cli -ErrorAction SilentlyContinue) {
        $cliPath = (Get-Command arduino-cli).Source
    }
    
    if (Test-Path $cliPath) {
        try {
            $boardJson = & $cliPath board list --format json | ConvertFrom-Json
            $detected = $boardJson.detected_ports | Where-Object { $_.matching_boards } | Select-Object -First 1
            if ($detected) { $Port = $detected.port.address }
        } catch {}
    }

    if (-not $Port) {
        $allPorts = [System.IO.Ports.SerialPort]::GetPortNames()
        if ($allPorts.Count -eq 1) {
            $Port = $allPorts[0]
        } elseif ($allPorts.Count -gt 1) {
            $Port = $allPorts | Sort-Object | Select-Object -Last 1
        }
    }
}

if (-not $Port) {
    Write-Error "No COM port detected. Please specify -Port COMx."
    exit 1
}

$serial = New-Object System.IO.Ports.SerialPort $Port, 115200, 'None', 8, 'One'
$serial.ReadTimeout = 500
$serial.DtrEnable = $true
$serial.RtsEnable = $true

$foundId = $null

try {
    $serial.Open()
    $stopwatch = [System.Diagnostics.Stopwatch]::StartNew()
    
    while ($stopwatch.Elapsed.TotalSeconds -lt $TimeoutSeconds -and -not $foundId) {
        try {
            $line = $serial.ReadLine().Trim()
            if ($line -match 'Device ID:\s*([0-9a-fA-F]{12})') {
                $candidate = $Matches[1].ToLower()
                if ($candidate -eq '000000000000') {
                    continue # Reject invalid all-zero MAC
                }
                if ($candidate -match '^[0-9a-f]{12}$') {
                    $foundId = $candidate
                    break
                }
            }
        } catch [System.TimeoutException] {
            # Expected on interval wait
        }
    }
} finally {
    if ($serial.IsOpen) {
        $serial.Close()
    }
    $serial.Dispose()
}

if ($foundId) {
    [System.IO.File]::WriteAllText($targetFile, "$foundId`n", [System.Text.Encoding]::UTF8)
    Write-Host "Device ID: $foundId"
} else {
    Write-Error "Failed to capture valid Device ID from serial port $Port within $TimeoutSeconds seconds."
    exit 1
}
