#!/usr/bin/env bash
set -euo pipefail

echo "[1/3] Building minimal frontend bundle..."
npm run build

echo "[2/3] Syncing dist into go-server/dist..."
rm -rf go-server/dist
cp -r dist go-server/dist

echo "[3/3] Cross-compiling Vespera.exe (Windows amd64)..."
cd go-server
go mod tidy
CGO_ENABLED=0 GOOS=windows GOARCH=amd64 go build -ldflags="-s -w" -o ../Vespera.exe .
echo "Compiled ../Vespera.exe ($(du -h ../Vespera.exe | cut -f1))"
