# Reads INGEST_TOKEN from .env and sets it as an encrypted Forge variable.
# Run from the test-impact-jira folder:  .\scripts\set-forge-token.ps1  [-Environment development]
param([string]$Environment = 'development')
$line = Get-Content (Join-Path $PSScriptRoot '..\.env') | Where-Object { $_ -like 'INGEST_TOKEN=*' } | Select-Object -First 1
if (-not $line) { throw 'INGEST_TOKEN not found in .env. Run: node scripts/new-token.mjs' }
$token = $line.Substring('INGEST_TOKEN='.Length)
forge variables set --encrypt INGEST_TOKEN $token -e $Environment
