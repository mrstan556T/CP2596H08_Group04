@echo off
setlocal
pushd "%~dp0" || exit /b 1
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\Start-Concordia.ps1" %*
set "rc=%errorlevel%"
popd
if not "%rc%"=="0" if /i not "%CONCORDIA_NO_PAUSE%"=="1" pause
exit /b %rc%
