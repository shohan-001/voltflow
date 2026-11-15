#Requires -Version 5.1
<#
.SYNOPSIS
  Idempotent ESP32 toolchain setup script for VoltFlow.
.DESCRIPTION
  Locates or installs arduino-cli, configures the Espressif board manager index,
  installs the esp32:esp32 core, and installs PubSubClient and ArduinoJson (7.x).
#>

[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'

Write-Host "=== VoltFlow ESP32 Toolchain Setup ===" -ForegroundColor Cyan

# 1. Locate arduino-cli
$cliPath = $null
$cmd = Get-Command arduino-cli -ErrorAction SilentlyContinue
if ($cmd) {
    $cliPath = $cmd.Source
} else {
    $candidates = @(
        "C:\Program Files\Arduino IDE\resources\app\lib\backend\resources\arduino-cli.exe",
        "C:\Program Files (x86)\Arduino IDE\resources\app\lib\backend\resources\arduino-cli.exe",
        "$env:LOCALAPPDATA\Programs\Arduino IDE\resources\app\lib\backend\resources\arduino-cli.exe"
    )
    foreach ($c in $candidates) {
        if (Test-Path $c) {
            $cliPath = $c
            break
        }
    }
}

if (-not $cliPath) {
    Write-Host "arduino-cli not found. Attempting installation via winget..." -ForegroundColor Yellow
    $winget = Get-Command winget -ErrorAction SilentlyContinue
    if ($winget) {
        & winget install Arduino.ArduinoCLI --accept-source-agreements --accept-package-agreements
        $cmd = Get-Command arduino-cli -ErrorAction SilentlyContinue
        if ($cmd) { $cliPath = $cmd.Source }
    }
}

if (-not $cliPath) {
    Write-Error "Could not locate or install arduino-cli. Please install Arduino IDE 2.x or arduino-cli."
    exit 1
}

Write-Host "Using arduino-cli at: $cliPath" -ForegroundColor Green
$versionInfo = & $cliPath version
Write-Host "arduino-cli version: $versionInfo"

# 2. Add to user PATH if not present
$cliDir = Split-Path -Parent $cliPath
$userPath = [Environment]::GetEnvironmentVariable('Path', 'User')
if ($userPath -notlike "*$cliDir*") {
    Write-Host "Adding $cliDir to User PATH..." -ForegroundColor Cyan
    [Environment]::SetEnvironmentVariable('Path', "$userPath;$cliDir", 'User')
    $env:Path = "$env:Path;$cliDir"
}

# 3. Configure board manager index URL
$espressifUrl = "https://espressif.github.io/arduino-esp32/package_esp32_index.json"
$configYaml = "$env:LOCALAPPDATA\Arduino15\arduino-cli.yaml"
if (-not (Test-Path $configYaml)) {
    Write-Host "Initializing arduino-cli configuration..."
    & $cliPath config init
}
Write-Host "Configuring Espressif board manager URL..."
& $cliPath config add board_manager.additional_urls $espressifUrl -ErrorAction SilentlyContinue

# 4. Update board index
Write-Host "Updating board index..."
& $cliPath core update-index

# 5. Check and install esp32:esp32 core
$installedCores = & $cliPath core list
if ($installedCores -notmatch "esp32:esp32") {
    Write-Host "Installing esp32:esp32 core..." -ForegroundColor Cyan
    & $cliPath core install "esp32:esp32@2.0.17"
} else {
    Write-Host "esp32:esp32 core already installed." -ForegroundColor Green
}

# 6. Check and install libraries
$installedLibs = & $cliPath lib list

if ($installedLibs -notmatch "PubSubClient") {
    Write-Host "Installing PubSubClient..." -ForegroundColor Cyan
    & $cliPath lib install "PubSubClient@2.8.0"
} else {
    Write-Host "PubSubClient already installed." -ForegroundColor Green
}

if ($installedLibs -notmatch "ArduinoJson") {
    Write-Host "Installing ArduinoJson (7.x)..." -ForegroundColor Cyan
    & $cliPath lib install "ArduinoJson"
} else {
    Write-Host "ArduinoJson already installed." -ForegroundColor Green
}

Write-Host "`n=== Toolchain Setup Completed Successfully ===" -ForegroundColor Green
