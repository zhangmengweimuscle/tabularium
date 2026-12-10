@echo off
cd /d "%~dp0"
python tabularium.py
if errorlevel 1 pause
