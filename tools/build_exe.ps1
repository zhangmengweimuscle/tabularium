# Build the portable single-file Tabularium.exe (Windows, PyInstaller).
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root
python -m PyInstaller `
  --noconfirm --clean --onefile --windowed `
  --name Tabularium `
  --icon web\favicon.ico `
  --add-data "web;web" `
  --add-data "tools;tools" `
  --exclude-module tkinter `
  tabularium.py
Write-Host "Built: $root\dist\Tabularium.exe"
