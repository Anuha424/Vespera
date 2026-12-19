@echo off
echo [1/3] Building minimal frontend bundle...
call npm run build
if %errorlevel% neq 0 exit /b %errorlevel%

echo [2/3] Copying dist into go-server\dist...
if exist go-server\dist rmdir /s /q go-server\dist
xcopy /e /i /y dist go-server\dist >nul

echo [3/3] Compiling ultra-lightweight Vespera.exe...
pushd go-server
go mod tidy
set CGO_ENABLED=0
set GOOS=windows
set GOARCH=amd64
go build -ldflags="-s -w" -o ..\Vespera.exe .
popd

echo Done! Launch Vespera.exe and open http://localhost:3000
pause
