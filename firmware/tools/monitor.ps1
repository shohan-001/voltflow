#Requires -Version 5.1
<#
.SYNOPSIS
  Monitors the ESP32 serial output for a specified duration and auto-exits.
.DESCRIPTION
  Reads serial output at 115200 baud for N seconds (default 30), redacting any
  sensitive strings such as base64 blobs or password-like tokens.
#>

[CmdletBinding()]
param(
    [int]$Seconds = 30,
    [string]$Port,
    [int]$BaudRate = 115200
)

$ErrorActionPreference = 'Stop'

# Auto-detect port if not provided
if (-not $Port) {
    $cliPath = "C:\Program Files\Arduino IDE\resources\app\lib\backend\resources\arduino-cli.exe"
    if (Get-Command arduino-cli -ErrorAction SilentlyContinue) {
        $cliPath = (Get-Command arduino-cli).Source
    }
    
    if (Test-Path $cliPath) {
        $boardJson = & $cliPath board list --format json | ConvertFrom-Json
        $detectedPort = $boardJson.detected_ports | Where-Object { $_.matching_boards } | Select-Object -First 1
        if ($detectedPort) {
            $Port = $detectedPort.port.address
        }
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

Write-Host "Opening serial port $Port at $BaudRate baud for $Seconds seconds..." -ForegroundColor Cyan

$serial = New-Object System.IO.Ports.SerialPort $Port, $BaudRate, 'None', 8, 'One'
$serial.ReadTimeout = 500
$serial.DtrEnable = $true
$serial.RtsEnable = $true

function Redact-Sensitive([string]$text) {
    if ([string]::IsNullOrEmpty($text)) { return $text }
    # Redact long base64 blocks (e.g. certificates, tokens, hashes)
    $text = [regex]::Replace($text, '[A-Za-z0-9+/=]{24,}', '[REDACTED_BASE64]')
    # Redact password / secret assignments
    $text = [regex]::Replace($text, '(?i)(password|pass|secret|token)\s*[:=]\s*\S+', '$1: [REDACTED]')
    return $text
}

try {
    $serial.Open()
    $stopwatch = [System.Diagnostics.Stopwatch]::StartNew()
    
    while ($stopwatch.Elapsed.TotalSeconds -lt $Seconds) {
        try {
            $line = $serial.ReadLine()
            if ($line) {
                $cleaned = Redact-Sensitive $line
                Write-Host $cleaned
            }
        } catch [System.TimeoutException] {
            # Expected on periodic telemetry
        }
    }
} finally {
    if ($serial.IsOpen) {
        $serial.Close()
    }
    $serial.Dispose()
    Write-Host "`nSerial monitoring ended after $([int]$stopwatch.Elapsed.TotalSeconds) seconds." -ForegroundColor Cyan
}
