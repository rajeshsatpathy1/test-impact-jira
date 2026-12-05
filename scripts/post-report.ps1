# Posts a Playwright JSON report to the deployed web trigger, using values from .env.
# .env needs INGEST_TOKEN and TEST_IMPACT_URL (the URL printed by `forge webtrigger create`).
# Examples:
#   .\scripts\post-report.ps1 -File samples\eshop-playwright-run1.json -Branch main
#   .\scripts\post-report.ps1 -File samples\eshop-playwright-flaky-repeat6.json -Branch ESHOP-1-slow-render
#   .\scripts\post-report.ps1 -Reset            # deletes all stored data for -Project (demo reset)
#   .\scripts\post-report.ps1 -File samples\x.json -Branch ESHOP-1-x -Repo me/shop -Base 1a2b3c4 -Commit 9f8e7d6
# The issue key is taken from the branch name unless -Issue is given.
# -Repo: which repository the run came from (baselines are kept per repo).
# -Base: the commit the branch is based on (git merge-base origin/main HEAD); it picks the baseline.
# -BaselineFlag: send baseline=true|false explicitly (normally worked out from the branch name).
# Pull request runs: -Pr <number> -Target <branch the PR merges into> -Title <PR title> -PrUrl <link>.
#   .\scripts\post-report.ps1 -File x.json -Branch ESHOP-1-x -Repo me/shop -Pr 11 -Target main -Base 1a2b3c4 -Title 'ESHOP-1: fix'
# PR lifecycle (no report file): -PrState open|closed|merged with -Repo and -Pr; -Merge <sha> for merged.
#   .\scripts\post-report.ps1 -PrState merged -Repo me/shop -Pr 11 -Merge 9f8e7d6
param(
  [string]$PrState,
  [string]$Merge,
  [string]$Pr,
  [string]$Target,
  [string]$Title,
  [string]$PrUrl,
  [string]$File,
  [string]$Project = 'ESHOP',
  [string]$Branch = 'local',
  [string]$Issue,
  [string]$Commit,
  [string]$Repo,
  [string]$Base,
  [string]$BaselineFlag,
  [switch]$Reset
)
$envFile = Join-Path $PSScriptRoot '..\.env'
function Get-EnvValue($name) {
  $l = Get-Content $envFile | Where-Object { $_ -like "$name=*" } | Select-Object -First 1
  if (-not $l) { throw "$name not found in .env" }
  $l.Substring($name.Length + 1)
}
$url = (Get-EnvValue 'TEST_IMPACT_URL').TrimEnd('/')
$headers = @{ 'X-Test-Impact-Token' = (Get-EnvValue 'INGEST_TOKEN') }

if ($Reset) {
  Invoke-RestMethod -Method Post -Uri "$url/reset?project=$Project" -Headers $headers | ConvertTo-Json
  return
}
if ($PrState) {
  $q = "project=$Project&repo=$([uri]::EscapeDataString($Repo))&pr=$Pr&state=$PrState"
  if ($Merge) { $q += "&merge=$Merge" }
  Invoke-RestMethod -Method Post -Uri "$url/pr-event?$q" -Headers $headers | ConvertTo-Json
  return
}
if (-not $File) { throw 'Pass -File <report.json> (or -Reset, or -PrState).' }

$query = "project=$Project&branch=$([uri]::EscapeDataString($Branch))"
if ($Issue) { $query += "&issue=$Issue" }
if ($Commit) { $query += "&commit=$Commit" }
if ($Repo) { $query += "&repo=$([uri]::EscapeDataString($Repo))" }
if ($Base) { $query += "&base=$Base" }
if ($BaselineFlag) { $query += "&baseline=$BaselineFlag" }
if ($Pr) { $query += "&pr=$Pr" }
if ($Target) { $query += "&target=$([uri]::EscapeDataString($Target))" }
if ($Title) { $query += "&title=$([uri]::EscapeDataString($Title))" }
if ($PrUrl) { $query += "&prurl=$([uri]::EscapeDataString($PrUrl))" }
Invoke-RestMethod -Method Post -Uri "$url/playwright?$query" -ContentType 'application/json' `
  -Headers $headers -InFile $File | ConvertTo-Json
