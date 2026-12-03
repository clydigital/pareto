# Windows local-only launch; credentials are user/machine-bound DPAPI secure strings.
param([switch]$Configure,[switch]$RefreshOnce,[switch]$SharedQuotaConfirmed,[switch]$CheckOnly)
$ErrorActionPreference = 'Stop'
if ($env:OS -ne 'Windows_NT') { throw 'This launcher requires Windows.' }
$repo = Split-Path -Parent $PSScriptRoot
$root = Join-Path $env:LOCALAPPDATA 'Pareto'
$market = Join-Path $root 'market'
$research = Join-Path $root 'research'
$secretDir = Join-Path $root 'credentials'
foreach ($dir in @($root,$market,$research,$secretDir)) {
  New-Item -ItemType Directory -Path $dir -Force | Out-Null
  if ((Get-Item -LiteralPath $dir).Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Private directory cannot be a reparse point.' }
}
$env:PARETO_MARKET_VAULT = $market
$env:PARETO_RESEARCH_VAULT = $research
function Save-Key([string]$Name,[string]$Prompt) {
  $secure = Read-Host $Prompt -AsSecureString
  if ($secure.Length -gt 0) {
    $file = Join-Path $secretDir ($Name + '.xml')
    $secure | Export-Clixml -LiteralPath $file
  }
  $secure.Dispose()
}
function Load-Key([string]$Name) {
  $file = Join-Path $secretDir ($Name + '.xml')
  if (!(Test-Path -LiteralPath $file)) { return }
  if ((Get-Item -LiteralPath $file).Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Invalid credential file.' }
  $secure = Import-Clixml -LiteralPath $file
  if ($secure -isnot [Security.SecureString]) { throw 'Invalid credential format.' }
  $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
  try { [Environment]::SetEnvironmentVariable($Name,[Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr),'Process') }
  finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr); $secure.Dispose() }
}
Push-Location $repo
try {
  if ($Configure) {
    Save-Key 'TWELVEDATA_API_KEY' 'Existing Twelve Data key (blank retains stored key)'
    Save-Key 'FMP_API_KEY' 'FMP key if available (blank retains stored key)'
  }
  Load-Key 'TWELVEDATA_API_KEY'
  Load-Key 'FMP_API_KEY'
  if ($SharedQuotaConfirmed) { $env:PARETO_SHARED_QUOTA_CONFIRMED = 'yes' }
  node --experimental-strip-types runtime/preflight.ts
  if ($LASTEXITCODE -ne 0) { throw 'Preflight failed.' }
  if ($CheckOnly) { return }
  if ($RefreshOnce) {
    if (!$SharedQuotaConfirmed) { throw 'Confirm shared provider quota and retention rights before collection.' }
    $env:PARETO_REFRESH_MODE = 'collect'
    $env:PARETO_REFRESH_APPROVED = 'yes'
    node --experimental-strip-types jobs/unified-refresh.ts
    if ($LASTEXITCODE -ne 0) { Write-Warning 'Collection incomplete; inspect Data Health. No automatic retry.' }
  }
  # The web reader never needs provider keys.
  foreach ($k in @('TWELVEDATA_API_KEY','TWELVE_DATA_API_KEY','FMP_API_KEY')) { Remove-Item ("Env:"+$k) -ErrorAction SilentlyContinue }
  node --experimental-strip-types web/server.ts
} finally {
  foreach ($k in @('TWELVEDATA_API_KEY','TWELVE_DATA_API_KEY','FMP_API_KEY','PARETO_REFRESH_MODE','PARETO_REFRESH_APPROVED','PARETO_SHARED_QUOTA_CONFIRMED')) { Remove-Item ("Env:"+$k) -ErrorAction SilentlyContinue }
  Pop-Location
}
