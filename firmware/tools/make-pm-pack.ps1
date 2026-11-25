#Requires -Version 5.1
<#
.SYNOPSIS
  Builds the VoltFlow firmware handoff pack for project managers.
.DESCRIPTION
  Assembles firmware-pack/ and voltflow-firmware-pack.zip outside git tracking.
  Performs strict pre-zip leak checks (never logging secret values).
  Optionally compiles the bench sketch with arduino-cli in an external temp folder.
#>

[CmdletBinding()]
param(
    [switch]$SkipCompile
)

$ErrorActionPreference = 'Stop'

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Definition
$repoRoot = (Resolve-Path "$scriptDir\..\..").Path

$packDir = Join-Path $repoRoot "firmware-pack"
$zipPath = Join-Path $repoRoot "voltflow-firmware-pack.zip"

Write-Host "==================================================" -ForegroundColor Cyan
Write-Host "  VoltFlow Firmware Handoff Pack Builder          " -ForegroundColor Cyan
Write-Host "==================================================" -ForegroundColor Cyan
Write-Host "Repository Root: $repoRoot"

# 1. Clean previous build artifacts
if (Test-Path $packDir) {
    Write-Host "`nCleaning existing firmware-pack/ directory..." -ForegroundColor Yellow
    Remove-Item -Path $packDir -Recurse -Force
}
if (Test-Path $zipPath) {
    Write-Host "Cleaning existing voltflow-firmware-pack.zip..." -ForegroundColor Yellow
    Remove-Item -Path $zipPath -Force
}

New-Item -ItemType Directory -Path $packDir -Force | Out-Null

# 2. Stage files into firmware-pack/
Write-Host "`nStaging files into firmware-pack/..." -ForegroundColor Cyan

# Create subdirectories
New-Item -ItemType Directory -Path (Join-Path $packDir "docs") -Force | Out-Null
New-Item -ItemType Directory -Path (Join-Path $packDir "contract") -Force | Out-Null
New-Item -ItemType Directory -Path (Join-Path $packDir "firmware\voltflow_print_id") -Force | Out-Null
New-Item -ItemType Directory -Path (Join-Path $packDir "firmware\voltflow_mqtt_bench") -Force | Out-Null

# Create README_FIRST.txt
$readmeFirstContent = @"
================================================================================
VoltFlow ESP32 Firmware Handoff Pack
================================================================================

Welcome to the VoltFlow Firmware Handoff Pack. This package contains all necessary
firmware source code, configurations, certificates, and specifications for flashing
and validating physical ESP32 smart meter hardware on the Sri Lanka National Grid.

--------------------------------------------------------------------------------
FILE MANIFEST & WHAT EACH FILE IS
--------------------------------------------------------------------------------

1. README_FIRST.txt
   This file. Quick reference, file index, and recommended reading order.

2. docs/PM_FIRMWARE_GUIDE.md
   Primary step-by-step firmware bringup, provisioning, and handoff guide.
   Contains complete instructions for deriving Device IDs, configuring EMQX
   topic ACLs, setting up secrets.h, using DEVICE_ID_OVERRIDE, and flashing.

3. docs/firmware-spec.md
   Detailed hardware specification: PZEM-004T v3 UART interface, relay coil
   pinout, 9 core electrical parameters, and Sri Lanka statutory bounds.

4. contract/mqtt.md
   Authoritative MQTT wire protocol specification: topic hierarchies, QoS levels,
   LWT retained status, and 1 Hz JSON telemetry schemas.

5. emqx-ca.crt
   EMQX Cloud Serverless Root CA Certificate for TLS 1.2+ encrypted communication
   over port 8883. Paste into secrets.h under MQTT_CA_CERT.

6. firmware/voltflow_print_id/voltflow_print_id.ino
   Diagnostic sketch. Flashed to the ESP32 to read its hardware Wi-Fi MAC
   address and output its 12-hex VoltFlow Device ID on the Serial Monitor.

7. firmware/voltflow_mqtt_bench/voltflow_mqtt_bench.ino
   Production reference bench sketch. Features TLS handshake on port 8883,
   Last Will and Testament (LWT), bidirectional relay control, simulated 1 Hz
   telemetry streaming, and safe default relay initialization (OFF).

8. firmware/voltflow_mqtt_bench/secrets.example.h
   Configuration template. Copy to "secrets.h" in the same directory and enter
   local Wi-Fi credentials, broker hostname, and device password.
   NOTE: Never commit or transmit secrets.h.

--------------------------------------------------------------------------------
RECOMMENDED READING & BRINGUP ORDER
--------------------------------------------------------------------------------

Step 1: Read docs/PM_FIRMWARE_GUIDE.md from start to finish.
Step 2: Flash firmware/voltflow_print_id/ to obtain the 12-hex Device ID.
Step 3: Provision the meter user and 6 ACL rules in the EMQX Cloud Console.
Step 4: Copy firmware/voltflow_mqtt_bench/secrets.example.h to secrets.h.
Step 5: Flash firmware/voltflow_mqtt_bench/ and verify live telemetry in console.
Step 6: Consult contract/mqtt.md and docs/firmware-spec.md for protocol details.
================================================================================
"@
Set-Content -Path (Join-Path $packDir "README_FIRST.txt") -Value $readmeFirstContent -Encoding UTF8

# Copy docs
Copy-Item (Join-Path $repoRoot "docs\PM_FIRMWARE_GUIDE.md") (Join-Path $packDir "docs\PM_FIRMWARE_GUIDE.md")
Copy-Item (Join-Path $repoRoot "docs\PM_HANDOFF_INSTRUCTIONS.md") (Join-Path $packDir "docs\PM_HANDOFF_INSTRUCTIONS.md")
Copy-Item (Join-Path $repoRoot "docs\firmware-spec.md") (Join-Path $packDir "docs\firmware-spec.md")

# Copy contract
Copy-Item (Join-Path $repoRoot "contract\mqtt.md") (Join-Path $packDir "contract\mqtt.md")

# Copy CA certificate from apps/api/certs/
Copy-Item (Join-Path $repoRoot "apps\api\certs\emqx-ca.crt") (Join-Path $packDir "emqx-ca.crt")

# Copy sketches
Copy-Item (Join-Path $repoRoot "firmware\voltflow_print_id\voltflow_print_id.ino") (Join-Path $packDir "firmware\voltflow_print_id\voltflow_print_id.ino")
Copy-Item (Join-Path $repoRoot "firmware\voltflow_mqtt_bench\voltflow_mqtt_bench.ino") (Join-Path $packDir "firmware\voltflow_mqtt_bench\voltflow_mqtt_bench.ino")
Copy-Item (Join-Path $repoRoot "firmware\voltflow_mqtt_bench\secrets.example.h") (Join-Path $packDir "firmware\voltflow_mqtt_bench\secrets.example.h")

# Explicit check: Ensure secrets.h was NEVER copied
$accidentalSecrets = Get-ChildItem -Path $packDir -Recurse -Filter "secrets.h" -File
if ($accidentalSecrets) {
    Remove-Item $accidentalSecrets.FullName -Force
    Write-Error "[FATAL] secrets.h was detected in staging directory and purged immediately!"
    exit 1
}

Write-Host "Staging complete. All requested files copied successfully." -ForegroundColor Green

# 3. Comprehensive Pre-Zip Leak Check
Write-Host "`n==================================================" -ForegroundColor Cyan
Write-Host "  Executing Strict Pre-Zip Leak Check             " -ForegroundColor Cyan
Write-Host "==================================================" -ForegroundColor Cyan

$leakErrors = @()

# Forbidden file name patterns
$forbiddenFilePatterns = @(
    '^\.env.*$',
    '^secrets\.h$',
    '^.*\.tokens.*$'
)

# Forbidden content patterns
$leakContentPatterns = @(
    @{ Name = 'Supabase Secret Key'; Pattern = 'sb_secret_[a-zA-Z0-9_\-]+' },
    @{ Name = 'Supabase Publishable Key'; Pattern = 'sb_publishable_[a-zA-Z0-9_\-]+' },
    @{ Name = 'JWT Token'; Pattern = '\beyJ[a-zA-Z0-9_\-]{10,}\b' },
    @{ Name = 'PEM Private Key Header'; Pattern = '-----BEGIN ([A-Z ]+)?PRIVATE KEY-----' },
    @{ Name = 'Password with Value'; Pattern = '(?i)\b(password|passwd)\s*=\s*(?!["'']?YOUR_|["'']?<|["'']?\.\.\.)([^\s"'';]+)' },
    @{ Name = '64-Hex String'; Pattern = '\b[0-9a-fA-F]{64}\b' }
)

$stagedFiles = Get-ChildItem -Path $packDir -Recurse -File

foreach ($file in $stagedFiles) {
    $relativePath = $file.FullName.Substring($packDir.Length + 1).Replace('\', '/')
    
    # 1. File Name Check
    foreach ($pattern in $forbiddenFilePatterns) {
        if ($file.Name -match $pattern) {
            $leakErrors += [PSCustomObject]@{
                File = $relativePath
                Line = 0
                Rule = "Forbidden File Name ($pattern)"
            }
        }
    }

    # 2. File Content Check
    $lineNum = 0
    foreach ($line in (Get-Content $file.FullName)) {
        $lineNum++
        foreach ($rule in $leakContentPatterns) {
            if ($line -match $rule.Pattern) {
                # STRICT SAFETY: Record ONLY filename and line number, NEVER the value
                $leakErrors += [PSCustomObject]@{
                    File = $relativePath
                    Line = $lineNum
                    Rule = $rule.Name
                }
            }
        }
    }
}

if ($leakErrors.Count -gt 0) {
    Write-Host "`n[LEAK CHECK FAILURE] Potential secrets or forbidden files detected!" -ForegroundColor Red
    foreach ($err in $leakErrors) {
        Write-Host "  -> File: $($err.File), Line: $($err.Line), Rule: $($err.Rule)" -ForegroundColor Red
    }
    Write-Host "`nAborting packaging. No zip archive created." -ForegroundColor Red
    exit 1
}

Write-Host "Leak check passed: 0 secret patterns found across $($stagedFiles.Count) staged files." -ForegroundColor Green

# 4. Create Zip Archive
Write-Host "`nCreating voltflow-firmware-pack.zip..." -ForegroundColor Cyan
Add-Type -AssemblyName System.IO.Compression.FileSystem

[System.IO.Compression.ZipFile]::CreateFromDirectory($packDir, $zipPath, [System.IO.Compression.CompressionLevel]::Optimal, $false)

Write-Host "Zip archive created: $zipPath" -ForegroundColor Green

# 5. List Zip Contents
Write-Host "`n==================================================" -ForegroundColor Cyan
Write-Host "  Zip Archive Contents List                       " -ForegroundColor Cyan
Write-Host "==================================================" -ForegroundColor Cyan

$zip = [System.IO.Compression.ZipFile]::OpenRead($zipPath)
$totalBytes = 0
try {
    $entries = $zip.Entries | Sort-Object FullName
    foreach ($entry in $entries) {
        $totalBytes += $entry.Length
        Write-Host ("  {0,-50} {1,10} bytes" -f $entry.FullName, $entry.Length)
    }
    Write-Host "--------------------------------------------------"
    Write-Host ("  Total: {0} files, {1:N0} bytes uncompressed" -f $entries.Count, $totalBytes)
} finally {
    $zip.Dispose()
}

# 6. Optional Compile Check with arduino-cli
Write-Host "`n==================================================" -ForegroundColor Cyan
Write-Host "  Compile Check (arduino-cli)                     " -ForegroundColor Cyan
Write-Host "==================================================" -ForegroundColor Cyan

$compileStatus = "not compiled"

if ($SkipCompile) {
    $compileStatus = "skipped via -SkipCompile"
    Write-Host "Compile check skipped by parameter." -ForegroundColor Yellow
} else {
    # Locate arduino-cli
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

    if ($cliPath -and (Test-Path $cliPath)) {
        Write-Host "Found arduino-cli at: $cliPath"
        
        # Check if esp32 core is installed
        $coreCheck = & $cliPath core list 2>&1
        if ($coreCheck -match 'esp32:esp32') {
            # Create isolated temporary directory OUTSIDE the repository
            $tempDir = Join-Path ([System.IO.Path]::GetTempPath()) ("voltflow_compile_test_" + [System.Guid]::NewGuid().ToString("N"))
            New-Item -ItemType Directory -Path $tempDir -Force | Out-Null
            
            try {
                $tempSketchDir = Join-Path $tempDir "voltflow_mqtt_bench"
                New-Item -ItemType Directory -Path $tempSketchDir -Force | Out-Null
                
                # Copy sketch source and placeholder secrets.example.h as secrets.h
                Copy-Item (Join-Path $packDir "firmware\voltflow_mqtt_bench\voltflow_mqtt_bench.ino") (Join-Path $tempSketchDir "voltflow_mqtt_bench.ino")
                Copy-Item (Join-Path $packDir "firmware\voltflow_mqtt_bench\secrets.example.h") (Join-Path $tempSketchDir "secrets.h")

                Write-Host "Compiling voltflow_mqtt_bench sketch in isolated temp folder..."
                Write-Host "Target FQBN: esp32:esp32:esp32"
                
                $buildOutput = & $cliPath compile --fqbn esp32:esp32:esp32 $tempSketchDir 2>&1
                if ($LASTEXITCODE -eq 0) {
                    $compileStatus = "compiled successfully (esp32:esp32:esp32)"
                    Write-Host "[SUCCESS] voltflow_mqtt_bench compiled cleanly with zero errors." -ForegroundColor Green
                } else {
                    $compileStatus = "compilation failed with exit code $LASTEXITCODE"
                    Write-Host "[FAIL] Compilation failed with exit code $($LASTEXITCODE):" -ForegroundColor Red
                    $buildOutput | Write-Host
                }
            } finally {
                # Securely clean up external temp directory
                if (Test-Path $tempDir) {
                    Remove-Item -Path $tempDir -Recurse -Force -ErrorAction SilentlyContinue
                }
            }
        } else {
            $compileStatus = "not compiled (esp32:esp32 core not installed)"
            Write-Host "esp32:esp32 core is not installed. Status: $compileStatus" -ForegroundColor Yellow
        }
    } else {
        $compileStatus = "not compiled (arduino-cli not found)"
        Write-Host "arduino-cli executable not found. Status: $compileStatus" -ForegroundColor Yellow
    }
}

Write-Host "`n==================================================" -ForegroundColor Cyan
Write-Host "  VoltFlow Firmware Pack Build Summary            " -ForegroundColor Cyan
Write-Host "==================================================" -ForegroundColor Cyan
Write-Host "Staging Directory: $packDir"
Write-Host "Zip Archive      : $zipPath"
Write-Host "Leak Check Status: PASSED (0 secrets found)" -ForegroundColor Green
Write-Host "Compile Status   : $compileStatus" -ForegroundColor Green
Write-Host "==================================================" -ForegroundColor Cyan
