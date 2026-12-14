# Copies the server's database backups to this Windows computer, so that losing the server does not lose the data.
#
#   Set up once:  powershell -ExecutionPolicy RemoteSigned -File deploy\pull-backup.ps1 -Install
#
# -Install copies this script into the backup folder and adds a scheduled task that runs that copy every day and at sign-in.
# A run fetches each backup this computer does not have yet (the server keeps 14 days, so days off are caught up), checks it
# against the server's checksum, and shows a notification if it fails or if the server has stopped making backups.
# The files hold the schools' data: keep the folder on this computer only, and do not share it.
param(
    [switch]$Install,
    [string]$Server = "root@217.216.65.76",
    [string]$Key = "$env:USERPROFILE\.ssh\contabo-school",
    [string]$Folder = "$env:USERPROFILE\EduCentrex-backups",
    [string]$ServerFolder = "/var/backups/educentrex",
    [int]$KeepDays = 60
)
$ErrorActionPreference = "Stop"
$taskName = "EduCentrex backup copy"

New-Item -ItemType Directory -Force $Folder | Out-Null

if ($Install) {
    $script = Join-Path $Folder "pull-backup.ps1"
    Copy-Item $PSCommandPath $script -Force
    $action = New-ScheduledTaskAction -Execute "powershell.exe" `
        -Argument "-NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy RemoteSigned -File `"$script`""
    $triggers = @(
        New-ScheduledTaskTrigger -Daily -At "10:00"
        New-ScheduledTaskTrigger -AtLogOn -User "$env:USERDOMAIN\$env:USERNAME"
    )
    # A missed time is run when the computer is next on; a failed run (no network yet) is tried again.
    $settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
        -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 15) -ExecutionTimeLimit (New-TimeSpan -Minutes 30)
    Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $triggers -Settings $settings -Force `
        -Description "Copies the EduCentrex server's database backups to $Folder" | Out-Null
    "Task '$taskName' added. Backups go to $Folder"
    return
}

$log = Join-Path $Folder "pull.log"
function Write-Log($text) { Add-Content -Path $log -Value "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') $text" -Encoding utf8 }

function Show-Warning($text) {
    Add-Type -AssemblyName System.Windows.Forms, System.Drawing
    $icon = New-Object System.Windows.Forms.NotifyIcon
    $icon.Icon = [System.Drawing.SystemIcons]::Warning
    $icon.Visible = $true
    $icon.ShowBalloonTip(15000, "EduCentrex backup", $text, "Warning")
    Start-Sleep -Seconds 15
    $icon.Dispose()
}

try {
    $options = @("-i", $Key, "-o", "IdentitiesOnly=yes", "-o", "BatchMode=yes", "-o", "ConnectTimeout=20")
    $list = @(& ssh.exe @options $Server "cd $ServerFolder && sha256sum school_erp-*.archive.gz")
    if ($LASTEXITCODE -ne 0) { throw "Could not read the backups on the server." }

    $names = @()
    $fetched = 0
    foreach ($line in $list) {
        if ($line -notmatch '^([0-9a-f]{64})\s+(school_erp-[0-9-]+\.archive\.gz)$') { continue }
        $hash = $Matches[1]
        $name = $Matches[2]
        $names += $name
        $target = Join-Path $Folder $name
        if ((Test-Path $target) -and (Get-FileHash $target -Algorithm SHA256).Hash -eq $hash) { continue }
        & scp.exe -q @options "${Server}:$ServerFolder/$name" "$target.part"
        if ($LASTEXITCODE -ne 0) { throw "Copying $name failed." }
        if ((Get-FileHash "$target.part" -Algorithm SHA256).Hash -ne $hash) { throw "$name arrived damaged." }
        Move-Item "$target.part" $target -Force
        Write-Log "copied $name ($((Get-Item $target).Length) bytes)"
        $fetched++
    }
    if (-not $names) { throw "The server has no backup." }

    # The names carry the server's clock, which is UTC.
    $newest = ($names | Sort-Object | Select-Object -Last 1) -replace '^school_erp-|\.archive\.gz$'
    $made = [datetime]::ParseExact($newest, "yyyy-MM-dd-HHmm", [cultureinfo]::InvariantCulture)
    if (([datetime]::UtcNow - $made).TotalHours -gt 50) { throw "The server's newest backup is from $newest UTC: its daily backup has stopped." }

    # Old copies go, but the latest seven always stay, however old they are.
    Get-ChildItem $Folder -Filter "school_erp-*.archive.gz" | Sort-Object Name -Descending | Select-Object -Skip 7 |
        Where-Object { $_.Name -match '^school_erp-(\d{4}-\d{2}-\d{2})' -and [datetime]$Matches[1] -lt (Get-Date).AddDays(-$KeepDays) } |
        Remove-Item

    Write-Log "ok: $fetched new, newest $newest UTC"
} catch {
    Write-Log "FAILED: $($_.Exception.Message)"
    Show-Warning $_.Exception.Message
    exit 1
}
