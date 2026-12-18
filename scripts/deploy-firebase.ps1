# Deploy CourtEdge PWA to Google Firebase Hosting (Free Spark Tier -> https://<project>.web.app)
Set-Location $PSScriptRoot\..
npm.cmd run build:client
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "Running Firebase Hosting deploy via npx firebase-tools..." -ForegroundColor Cyan
Write-Host "If not signed in yet, run: npx.cmd firebase-tools login" -ForegroundColor Yellow
npx.cmd firebase-tools deploy --only hosting
