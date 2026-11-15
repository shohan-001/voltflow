#Requires -Version 5.1
<#
.SYNOPSIS
  Compiles and flashes firmware/voltflow_mqtt_bench to the connected ESP32.
.DESCRIPTION
  Auto-detects the active COM port and chip type (ESP32-C3, S3, or classic ESP32),
  compiles the sketch, and uploads it.
#>

[CmdletBinding()]
param(
    [string]$Port,
    [string]$Fqbn
)

$ErrorActionPreference = 'Stop'

$repoRoot = (Resolve-Path "$PSScriptRoot\..\..").Path
$sketchPath = "$repoRoot\firmware\voltflow_mqtt_bench"
$secretsPath = "$sketchPath\secrets.h"

if (-not (Test-Path $secretsPath)) {
    Write-Error "firmware/voltflow_mqtt_bench/secrets.h is missing. Please run .\firmware\tools\make-secrets.ps1 -DeviceId <your-device-id> first."
    exit 1
}

# Locate arduino-cli
$cliPath = "C:\Program Files\Arduino IDE\resources\app\lib\backend\resources\arduino-cli.exe"
if (Get-Command arduino-cli -ErrorAction SilentlyContinue) {
    $cliPath = (Get-Command arduino-cli).Source
}

if (-not (Test-Path $cliPath)) {
    Write-Error "arduino-cli executable not found. Run .\firmware\tools\setup-toolchain.ps1 first."
    exit 1
}

# Auto-detect port if not provided
if (-not $Port) {
    try {
        $boardJson = & $cliPath board list --format json | ConvertFrom-Json
        $detected = $boardJson.detected_ports | Where-Object { $_.matching_boards } | Select-Object -First 1
        if ($detected) {
            $Port = $detected.port.address
        }
    } catch {}

    if (-not $Port) {
        $allPorts = [System.IO.Ports.SerialPort]::GetPortNames()
        if ($allPorts.Count -eq 1) {
            $Port = $allPorts[0]
        } elseif ($allPorts.Count -gt 1) {
            $usbPort = $allPorts | Where-Object { $_ -match 'COM14' } | Select-Object -First 1
            if ($usbPort) {
                $Port = $usbPort
            } else {
                $Port = $allPorts | Sort-Object | Select-Object -Last 1
            }
        }
    }
}

if (-not $Port) {
    Write-Error "No COM port detected. Connect the ESP32 via USB or specify -Port COMx."
    exit 1
}

# Auto-detect FQBN if user did not explicitly provide one
if (-not $Fqbn) {
    $Fqbn = "esp32:esp32:esp32" # fallback default
    $esptoolPath = Get-ChildItem "$env:LOCALAPPDATA\Arduino15\packages\esp32\tools\esptool_py" -Recurse -Filter "esptool.exe" -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty FullName
    if ($esptoolPath -and (Test-Path $esptoolPath)) {
        try {
            $chipOutput = & $esptoolPath --port $Port chip-id 2>&1
            if ($chipOutput -match 'ESP32-C3') {
                $Fqbn = "esp32:esp32:esp32c3"
            } elseif ($chipOutput -match 'ESP32-S3') {
                $Fqbn = "esp32:esp32:esp32s3"
            } elseif ($chipOutput -match 'ESP32-S2') {
                $Fqbn = "esp32:esp32:esp32s2"
            }
        } catch {}
    }
}

Write-Host "=== VoltFlow Bench Firmware Flasher ===" -ForegroundColor Cyan
Write-Host "Target Sketch: $sketchPath"
Write-Host "COM Port     : $Port"
Write-Host "FQBN         : $Fqbn"

Write-Host "`n[1/2] Compiling firmware/voltflow_mqtt_bench..." -ForegroundColor Cyan
& $cliPath compile --fqbn $Fqbn $sketchPath
if ($LASTEXITCODE -ne 0) {
    Write-Error "Compilation failed."
    exit 1
}

Write-Host "`n[2/2] Uploading firmware to $Port..." -ForegroundColor Cyan
Write-Host "(Note: If upload stalls at 'Connecting...', press and hold the BOOT button on the ESP32)" -ForegroundColor Yellow

& $cliPath upload -p $Port --fqbn $Fqbn $sketchPath
if ($LASTEXITCODE -ne 0) {
    Write-Error "Upload failed."
    exit 1
}

Write-Host "`n=== Flashing Completed Successfully ===" -ForegroundColor Green
