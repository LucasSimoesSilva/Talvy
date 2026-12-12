@echo off
title Talvy - Cofre de Checagem Bancaria
cd /d "%~dp0"

if not exist "node_modules" (
  echo Installing root dependencies...
  call npm install
)

if not exist "server\node_modules" (
  echo Installing server dependencies...
  call npm install --prefix server
)

if not exist "client\node_modules" (
  echo Installing client dependencies...
  call npm install --prefix client
)

echo Starting Talvy at http://localhost:5173 ...
start "" http://localhost:5173
call npm run dev
pause