# One-command publish of CourtEdge PWA to GitHub Pages (https://vlipfire.github.io/courtedge/)
param(
  [string]$RepoName = "courtedge"
)
Set-Location $PSScriptRoot\..
npm.cmd run build:client
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

if (-not (Test-Path .git)) {
  git init -b main
  git add .
  git commit -m "Initial CourtEdge Dual-Sport PWA"
}
gh repo create $RepoName --public --source=. --remote=origin --push
gh api -X POST "repos/Vlipfire/$RepoName/pages" -f build_type=workflow
Write-Host "GitHub Pages enabled! Your iPhone PWA URL will be: https://vlipfire.github.io/$RepoName/" -ForegroundColor Green
