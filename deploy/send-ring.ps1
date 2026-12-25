# Lets your own server ring people. Asks for three values from Sarvam Voice Agents and sends them to the server.
# powershell -ExecutionPolicy Bypass -File deploy\send-ring.ps1 -Server <address> -KeyFile <ssh key>
param([Parameter(Mandatory)][string]$Server, [Parameter(Mandatory)][string]$KeyFile)
$reach = '-i', $KeyFile, '-o', 'ConnectTimeout=10', '-o', 'BatchMode=yes', "ubuntu@$Server"
Write-Host 'Connecting...'
foreach ($try in 1..6) { ssh @reach true; if ($LASTEXITCODE -eq 0) { break }; Write-Host 'Trying to connect again...' }
if ($LASTEXITCODE -ne 0) { Write-Host 'Could not connect to the server.'; exit 1 }
Write-Host 'Connected. Paste each value and press Enter.'
$org = (Read-Host '1 of 3. Organisation ID').Trim()
$workspace = (Read-Host '2 of 3. Workspace ID').Trim()
$hidden = Read-Host '3 of 3. Voice Agents API key (nothing readable is shown)' -AsSecureString
$key = [Net.NetworkCredential]::new('', $hidden).Password.Trim()
if (-not ($org -and $workspace -and $key)) { Write-Host 'One of them was empty. Nothing was changed.'; exit 1 }
$OutputEncoding = [Text.Encoding]::ASCII
$key, $org, $workspace | ssh @reach 'sudo trunk-call ring'
exit $LASTEXITCODE
