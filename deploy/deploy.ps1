# Redeploys the test or the live server from what is on GitHub (docs/test-server.md). ASCII only.
#   powershell -ExecutionPolicy RemoteSigned -File deploy\deploy.ps1 test     (builds branch "test")
#   powershell -ExecutionPolicy RemoteSigned -File deploy\deploy.ps1 live     (backup first, asks for LIVE, builds branch "main")
param([Parameter(Mandatory = $true)][ValidateSet("test", "live")][string]$To)

. (Join-Path $PSScriptRoot "lib-deploy.ps1")
Push-Location (Join-Path $PSScriptRoot "..")
$branch = if ($To -eq "live") { "main" } else { "test" }
$app = if ($To -eq "live") { $LiveApp } else { $TestApp }
$failed = $false
try {
    # The server builds from GitHub, so something not pushed would silently be left out.
    Invoke-Git fetch --quiet origin
    if (& git rev-list "origin/$branch..$branch") { throw "'$branch' ke kuch commits push nahi hue. Pehle: git push origin $branch" }
    Write-Host "$($To.ToUpper()) par jayega:" -ForegroundColor Yellow
    & git log --oneline -3 "origin/$branch"
    if ($To -eq "live") {
        if ((Read-Host "Test par dekh liya? Live par deploy karne ke liye LIVE likhein") -cne "LIVE") { throw "Aapne LIVE nahi likha, kuch nahi hua." }
        Write-Host "Live database ka backup..." -ForegroundColor Cyan
        Invoke-Server "bash /opt/educentrex/deploy/backup.sh"
    }
    Publish-App $app
    Test-Site $app.Url
} catch {
    Write-Host "RUKA: $($_.Exception.Message)" -ForegroundColor Red
    $failed = $true
} finally {
    Pop-Location
}
if ($failed) { exit 1 }
