# Sends a tested feature branch to the LIVE server: backup, merge into "main", push, redeploy (docs/test-server.md). ASCII only.
# Only what is already on "test" can go. "test" itself is never merged into "main".
#   powershell -ExecutionPolicy RemoteSigned -File deploy\push-live.ps1                    (the branch you are on)
#   powershell -ExecutionPolicy RemoteSigned -File deploy\push-live.ps1 feature/xyz
#   add -DryRun to only check, without changing anything
param([string]$Branch, [switch]$DryRun)

. (Join-Path $PSScriptRoot "lib-deploy.ps1")
Push-Location (Join-Path $PSScriptRoot "..")
$start = (& git branch --show-current)
$failed = $false
try {
    $Branch = Get-WorkBranch $Branch
    Invoke-Git fetch --quiet origin
    & git merge-base --is-ancestor $Branch origin/test
    if ($LASTEXITCODE -ne 0) { throw "'$Branch' abhi test par poori nahi gayi. Pehle push-test.ps1 chalayein aur test.educentrex.in par dekhein." }
    Write-Host "LIVE par jayega: $Branch" -ForegroundColor Yellow
    & git log --oneline "origin/main..$Branch"
    if ($DryRun) {
        Invoke-Server "true" | Out-Null
        Write-Host "Sirf jaanch (DryRun): sab theek, kuch badla nahi." -ForegroundColor Green
    } else {
        if ((Read-Host "Test par dekh liya? Live par bhejne ke liye LIVE likhein") -cne "LIVE") { throw "Aapne LIVE nahi likha, kuch nahi bheja." }
        Write-Host "Live database ka backup..." -ForegroundColor Cyan
        Invoke-Server "bash /opt/educentrex/deploy/backup.sh"
        Send-Branch "main" $Branch
        Publish-App $LiveApp
        Test-Site $LiveApp.Url
    }
} catch {
    Write-Host "RUKA: $($_.Exception.Message)" -ForegroundColor Red
    $failed = $true
} finally {
    if ((& git branch --show-current) -ne $start) { & git checkout $start }
    Pop-Location
}
if ($failed) { exit 1 }
