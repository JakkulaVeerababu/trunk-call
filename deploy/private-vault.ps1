# Run as the Windows account that manages the deployment. No secret in command-line arguments.
[CmdletBinding()]
param(
    [Parameter(Mandatory=$true)][ValidateSet("Sync","Verify","Extract")][string]$Action,
    [string]$Server,
    [string]$KeyPath,
    [string]$Day = ([DateTime]::UtcNow.AddMinutes(330).ToString('yyyy-MM-dd')),
    [ValidateSet("trunk-call-web","trunk-call")][string]$Service,
    [string]$Destination
)
$ErrorActionPreference = "Stop"
Set-StrictMode -Version Latest
Add-Type -AssemblyName System.Security
$node = (Get-Command node.exe -CommandType Application -ErrorAction Stop | Select-Object -First 1).Source
$tool = Join-Path (Split-Path -Parent $PSScriptRoot) "scripts\vault.ts"
$root = Join-Path $env:LOCALAPPDATA "Trunk Call\Recovery"
if ($Day -notmatch '^20\d\d-\d\d-\d\d$') { throw "Expected an ISO date." }
if ($Action -eq "Sync" -and ($Server -notmatch '^[a-z][a-z0-9-]*@[a-zA-Z0-9.-]+$' -or !(Test-Path -LiteralPath $KeyPath -PathType Leaf))) {
    throw "Supply the existing SSH destination and identity file."
}
if ($Action -eq "Extract" -and (!$Service -or !$Destination -or ![System.IO.Path]::IsPathRooted($Destination))) {
    throw "Select one service and the absolute path to a new private folder for offline recovery."
}
function Set-PrivateVaultFolder([string]$folder) {
    $item = Get-Item -Force -LiteralPath $folder
    if (!$item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw "Use a real directory." }
    $me = [System.Security.Principal.WindowsIdentity]::GetCurrent().User
    $acl = New-Object Security.AccessControl.DirectorySecurity
    $acl.SetAccessRuleProtection($true,$false)
    $acl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new($me,'FullControl','ContainerInherit,ObjectInherit','None','Allow'))
    if ($PSVersionTable.PSEdition -eq 'Desktop') { $item.SetAccessControl($acl) }
    else { [IO.FileSystemAclExtensions]::SetAccessControl($item,$acl) }
}
if (!(Test-Path -LiteralPath $root)) { $null = New-Item -ItemType Directory -Path $root -Force }
Set-PrivateVaultFolder $root
$env:TMP=$root
$env:TEMP=$root
$OutputEncoding = [System.Text.UTF8Encoding]::new($false)
function Test-VaultEnvelope([byte[]]$bytes,[byte[]]$tag,[string]$name,[string]$date,[string]$outFolder) {
    $plain = [Security.Cryptography.ProtectedData]::Unprotect($bytes,$tag,'CurrentUser')
    try {
        $json = [Text.Encoding]::UTF8.GetString($plain)
        if ($outFolder) {
            $result = $json | & $node $tool extract $name $date $outFolder
        } else {
            $result = $json | & $node $tool drill $name $date
        }
        if ($LASTEXITCODE -ne 0 -or !(ConvertFrom-Json $result).verified) { throw "Snapshot failed validation." }
    } finally { [Array]::Clear($plain,0,$plain.Length) }
}
function Read-PrivateImage([string]$name,[string]$date) {
    for ($try=0; $try -lt 4; $try++) {
        $data = & "$env:SystemRoot\System32\OpenSSH\ssh.exe" -T -o BatchMode=yes -o ConnectTimeout=8 -o IdentitiesOnly=yes -o StrictHostKeyChecking=yes -o ServerAliveInterval=10 -o ServerAliveCountMax=4 -i $KeyPath $Server "cd /opt/$name && sudo -n -u $account /usr/bin/node scripts/vault.ts send $name $date"
        if ($LASTEXITCODE -eq 0 -and $data -is [string] -and $data.Length -lt 50331648) { return $data }
        if ($LASTEXITCODE -ne 255) { break }
        Start-Sleep -Seconds 3
    }
    throw "Snapshot transfer unavailable. Retained local copies."
}
$targets=if($Service){@($Service)}else{@('trunk-call-web','trunk-call')}
foreach ($name in $targets) {
    $account=if($name -eq 'trunk-call-web'){'trunkweb'}else{'trunkcall'}
    $path=Join-Path $root "$name-$Day.dpapi"
    $context=[Text.Encoding]::UTF8.GetBytes("trunk-v1/$name/$Day")
    if ($Action -eq "Sync" -and !(Test-Path -LiteralPath $path)) {
        $data=Read-PrivateImage $name $Day
        $plain=[Text.Encoding]::UTF8.GetBytes($data)
        $data=$null
        try { $encrypted=[Security.Cryptography.ProtectedData]::Protect($plain,$context,'CurrentUser') }
        finally { [Array]::Clear($plain,0,$plain.Length) }
        Test-VaultEnvelope $encrypted $context $name $Day ""
        $draft=Join-Path $root ([Guid]::NewGuid().ToString("N")+".partial")
        try {
            [IO.File]::WriteAllBytes($draft,$encrypted)
            Test-VaultEnvelope ([IO.File]::ReadAllBytes($draft)) $context $name $Day ""
            [IO.File]::Move($draft,$path)
        } finally { if (Test-Path -LiteralPath $draft) { Remove-Item -LiteralPath $draft } }
    }
    $file=Get-Item -LiteralPath $path
    if (($file.Attributes -band [IO.FileAttributes]::ReparsePoint) -or $file.Length -gt 55MB) { throw "Invalid archive." }
    $folder=""
    if ($Action -eq "Extract") {
        if (Test-Path -LiteralPath $Destination) { throw "Choose a new recovery folder." }
        $folder=(New-Item -ItemType Directory -Path $Destination).FullName
        Set-PrivateVaultFolder $folder
    }
    Test-VaultEnvelope ([IO.File]::ReadAllBytes($path)) $context $name $Day $folder
    Write-Output "$Day $name verified"
}
if ($Action -eq "Sync" -and !$Service) {
    $cutoff = ([DateTime]::UtcNow.AddMinutes(330).AddDays(-6)).ToString("yyyy-MM-dd")
    foreach ($file in Get-ChildItem -LiteralPath $root -File -Filter 'trunk-call-*.dpapi') {
        if (($file.Attributes -band [IO.FileAttributes]::ReparsePoint) -or $file.Length -gt 55MB) { continue }
        if ($file.Name -match '^(trunk-call(?:-web)?)-(20\d\d-\d\d-\d\d)\.dpapi$' -and $Matches[2] -lt $cutoff) {
            $s=$Matches[1]; $d=$Matches[2]
            $context=[Text.Encoding]::UTF8.GetBytes("trunk-v1/$s/$d")
            Test-VaultEnvelope ([IO.File]::ReadAllBytes($file.FullName)) $context $s $d ""
            Remove-Item -LiteralPath $file.FullName
        }
    }
    [IO.File]::WriteAllText((Join-Path $root 'verified.txt'),"Both verified for IST $Day at $([DateTime]::UtcNow.ToString('o'))")
}
