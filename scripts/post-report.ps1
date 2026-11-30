# Posts a Playwright JSON report to the deployed web trigger, using values from .env.
# .env needs INGEST_TOKEN and TEST_IMPACT_URL (the URL printed by `forge webtrigger create`).
# The older FLAKELENS_URL name is still read if TEST_IMPACT_URL is missing.
# Examples:
#   .\scripts\post-report.ps1 -File samples\eshop-playwright-run1.json -Branch main
#   .\scripts\post-report.ps1 -File samples\eshop-playwright-flaky-repeat6.json -Branch ESHOP-1-slow-render
#   .\scripts\post-report.ps1 -Reset            # deletes all stored data for -Project (demo reset)
# The issue key is taken from the branch name unless -Issue is given.
param(
  [string]$File,
  [string]$Project = 'ESHOP',
  [string]$Branch = 'local',
  [string]$Issue,
  [string]$Commit,
  [switch]$Reset
)
$envFile = Join-Path $PSScriptRoot '..\.env'
function Get-EnvValue([string[]]$names) {
  foreach ($name in $names) {
    $l = Get-Content $envFile | Where-Object { $_ -like "$name=*" } | Select-Object -First 1
    if ($l) { return $l.Substring($name.Length + 1) }
  }
  throw "$($names -join ' or ') not found in .env"
}
$url = (Get-EnvValue 'TEST_IMPACT_URL', 'FLAKELENS_URL').TrimEnd('/')
$headers = @{ 'X-Test-Impact-Token' = (Get-EnvValue 'INGEST_TOKEN') }

if ($Reset) {
  Invoke-RestMethod -Method Post -Uri "$url/reset?project=$Project" -Headers $headers | ConvertTo-Json
  return
}
if (-not $File) { throw 'Pass -File <report.json> (or -Reset).' }

$query = "project=$Project&branch=$([uri]::EscapeDataString($Branch))"
if ($Issue) { $query += "&issue=$Issue" }
if ($Commit) { $query += "&commit=$Commit" }
Invoke-RestMethod -Method Post -Uri "$url/playwright?$query" -ContentType 'application/json' `
  -Headers $headers -InFile $File | ConvertTo-Json
