@echo off
rem AI GM (Ollama) server - portable. Models are stored in .\ollama\models next to this file,
rem so it works on any PC and any drive letter.
cd /d "%~dp0"
set "OLLAMA_MODELS=%~dp0ollama\models"
set "OLLAMA_ORIGINS=http://localhost:3000,http://127.0.0.1:3000"
echo AI GM server starting... (keep this window open, close it to stop)
"%~dp0ollama\ollama.exe" serve
pause
