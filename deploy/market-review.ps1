# Launch in a local Windows PowerShell window under the operator's account.
[CmdletBinding()]
param(
    [Parameter(Mandatory=$true)][ValidateSet("File","Key")][string]$Mode,
    [string]$Source,
    [string]$Server,
    [string]$KeyPath,
    [switch]$PreviewOnly
)
$ErrorActionPreference="Stop"
Set-StrictMode -Version Latest
$node=(Get-Command node.exe -CommandType Application -ErrorAction Stop | Select-Object -First 1).Source
$tool=Join-Path (Split-Path -Parent $PSScriptRoot) 'scripts\import-market-checks.ts'
$review=Join-Path $env:LOCALAPPDATA 'Trunk Call\Market review'
$null=New-Item -ItemType Directory -Force -Path $review
$file=Join-Path $review ((Get-Date -Format 'yyyyMMdd-HHmmss')+'-'+[Guid]::NewGuid().ToString('N').Substring(0,6)+'.json')
if ($Mode -eq 'File' -and !$Source) {
    Add-Type -AssemblyName System.Windows.Forms
    $dialog=New-Object System.Windows.Forms.OpenFileDialog
    $dialog.Filter='Official daily mandi report (*.csv, *.json)|*.csv;*.json'
    if ($dialog.ShowDialog() -ne 'OK') { return }
    $Source=$dialog.FileName
}
if ($Mode -eq 'Key') {
    $previous=$env:DATA_GOV_IN_API_KEY
    $secure=Read-Host 'Enter your data.gov.in API key privately. It will be used once' -AsSecureString
    try {
        $env:DATA_GOV_IN_API_KEY=[System.Net.NetworkCredential]::new('operator',$secure).Password
        $summary=& $node $tool --review --key $file
    } finally {
        $env:DATA_GOV_IN_API_KEY=$previous
        $secure.Dispose()
    }
} else {
    $summary=& $node $tool --review (Resolve-Path -LiteralPath $Source).Path $file
}
if ($LASTEXITCODE -ne 0) { throw 'No valid snapshot prepared.' }
$stats=ConvertFrom-Json -InputObject $summary
Write-Output "Validated $($stats.records) rows across $($stats.destinations) markets. Dates $($stats.oldest) to $($stats.newest)."
Write-Output "Review the normalized file in $file"
if ($PreviewOnly) { return }
if ($Server -notmatch '^[a-z][a-z0-9-]*@[a-zA-Z0-9.-]+$' -or !(Test-Path -LiteralPath $KeyPath -PathType Leaf)) { throw 'Check the existing deployment settings.' }
$body=[IO.File]::ReadAllText($file)
Write-Output "Verify origin, variety, date, grade and rupees per quintal against the official report."
if ((Read-Host 'Type INSTALL to replace the official comparison file on both services') -cne 'INSTALL') { return }
$OutputEncoding=[Text.UTF8Encoding]::new($false)
foreach($name in @('trunk-call-web','trunk-call')){
    $account=if($name -eq 'trunk-call-web'){'trunkweb'}else{'trunkcall'}
    for($attempt=1;$attempt -le 4;$attempt++){
        $body | & "$env:SystemRoot\System32\OpenSSH\ssh.exe" -T -o StrictHostKeyChecking=yes -o ConnectTimeout=8 -o BatchMode=yes -o IdentitiesOnly=yes -i $KeyPath $Server "cd /opt/$name && sudo -n -u $account /usr/bin/node scripts/import-market-checks.ts --reviewed-stdin"
        if ($LASTEXITCODE -ne 255) {break}
    }
    if ($LASTEXITCODE -ne 0) { throw "Update failed for $name. Check both installations before relying on this snapshot." }
    Write-Output "$name updated"
}
