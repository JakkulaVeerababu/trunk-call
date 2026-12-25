# Lets your own server ring people. Asks for three values from Sarvam Voice Agents and sends them to the server.
# powershell -ExecutionPolicy Bypass -File deploy\send-ring.ps1 -Server <address> -KeyFile <ssh key> [-Org <id> -Workspace <id>]
param([Parameter(Mandatory)][string]$Server, [Parameter(Mandatory)][string]$KeyFile, [string]$Org, [string]$Workspace)
$reach = '-i', $KeyFile, '-o', 'ConnectTimeout=10', '-o', 'BatchMode=yes', '-o', 'ServerAliveInterval=5', '-o', 'ServerAliveCountMax=3', "ubuntu@$Server"
Write-Host 'Connecting...'
foreach ($try in 1..6) { ssh -n @reach true; if ($LASTEXITCODE -eq 0) { break }; Write-Host 'Trying to connect again...' }
if ($LASTEXITCODE -ne 0) { Write-Host 'Could not connect to the server.'; exit 1 }
Write-Host 'Connected. Paste each value and press Enter.'
if (-not $Org) { $Org = Read-Host 'Organisation ID' }
if (-not $Workspace) { $Workspace = Read-Host 'Workspace ID' }
$hidden = Read-Host 'Voice Agents API key (nothing readable is shown)' -AsSecureString
$key = [Net.NetworkCredential]::new('', $hidden).Password.Trim()
if (-not ($Org.Trim() -and $Workspace.Trim() -and $key)) { Write-Host 'One of them was empty. Nothing was changed.'; exit 1 }
$OutputEncoding = [Text.Encoding]::ASCII
# 255 means that the connection failed, so nothing was sent.
foreach ($try in 1..6) {
  $key, $Org.Trim(), $Workspace.Trim() | ssh @reach 'sudo trunk-call ring'
  if ($LASTEXITCODE -ne 255) { break }
  Write-Host 'Trying to connect again...'
}
exit $LASTEXITCODE
