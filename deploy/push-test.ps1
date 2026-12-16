# Sends a feature branch to the test server: merge into "test", push, redeploy (docs/test-server.md). ASCII only.
#   powershell -ExecutionPolicy RemoteSigned -File deploy\push-test.ps1                    (the branch you are on)
#   powershell -ExecutionPolicy RemoteSigned -File deploy\push-test.ps1 feature/xyz
#   add -DryRun to only check, without changing anything
param([string]$Branch, [switch]$DryRun)

. (Join-Path $PSScriptRoot "lib-deploy.ps1")
Push-Location (Join-Path $PSScriptRoot "..")
$start = (& git branch --show-current)
$failed = $false
try {
    $Branch = Get-WorkBranch $Branch
    Invoke-Git fetch --quiet origin
    Write-Host "TEST par jayega: $Branch" -ForegroundColor Cyan
    & git log --oneline "origin/test..$Branch"
    if ($DryRun) {
        Invoke-Server "true" | Out-Null
        Write-Host "Sirf jaanch (DryRun): sab theek, kuch badla nahi." -ForegroundColor Green
    } else {
        Send-Branch "test" $Branch
        Publish-App $TestApp
        Test-Site $TestApp.Url
    }
} catch {
    Write-Host "RUKA: $($_.Exception.Message)" -ForegroundColor Red
    $failed = $true
} finally {
    if ((& git branch --show-current) -ne $start) { & git checkout $start }
    Pop-Location
}
if ($failed) { exit 1 }
