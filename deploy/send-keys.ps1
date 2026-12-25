# Copies the Sarvam key and the phone secret from this computer's .env to your own server, without showing them.
# powershell -ExecutionPolicy Bypass -File deploy\send-keys.ps1 -Server <address> -KeyFile <ssh key>
param([Parameter(Mandatory)][string]$Server, [Parameter(Mandatory)][string]$KeyFile)
$settings = @{}
foreach ($line in Get-Content (Join-Path $PSScriptRoot '..\.env')) { if ($line -match '^([A-Z_]+)=(.*)$') { $settings[$Matches[1]] = $Matches[2].Trim() } }
foreach ($name in 'SARVAM_API_KEY', 'PHONE_SECRET') { if (-not $settings[$name]) { Write-Host "$name is missing in .env"; exit 1 } }
$reach = '-i', $KeyFile, '-o', 'ConnectTimeout=10', '-o', 'BatchMode=yes', '-o', 'ServerAliveInterval=5', '-o', 'ServerAliveCountMax=3', "ubuntu@$Server"
foreach ($try in 1..6) { ssh -n @reach true; if ($LASTEXITCODE -eq 0) { break }; Write-Host 'Trying to connect again...' }
if ($LASTEXITCODE -ne 0) { Write-Host 'Could not connect to the server.'; exit 1 }
$OutputEncoding = [Text.Encoding]::ASCII
$settings['SARVAM_API_KEY'], $settings['PHONE_SECRET'] | ssh @reach 'sudo trunk-call keys'
exit $LASTEXITCODE
