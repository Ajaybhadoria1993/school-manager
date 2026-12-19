# Shared by push-test.ps1 and push-live.ps1 (docs/test-server.md). ASCII only: Windows PowerShell reads this file as ANSI.
# Failures of git and ssh are read from their exit code; "throw" stops the script.
$ErrorActionPreference = "Continue"

$Server = "root@13.140.71.205"
$SshKey = Join-Path $env:USERPROFILE ".ssh\contabo-school"
$TestApp = @{ Id = "oqvzn7cmwwkg4blerwjrkmmv"; Url = "https://test.educentrex.in" }
$LiveApp = @{ Id = "fliiyopgxzku6lbim0fwkw9k"; Url = "https://educentrex.in" }

function Invoke-Git {
    & git @args
    if ($LASTEXITCODE -ne 0) { throw "git $($args -join ' ') nahi chala (upar ka message dekhein)." }
}

# Changes the branch and makes sure it really changed: on Windows another program (editor, antivirus) can hold .git/HEAD for a
# moment, and git then leaves you on the old branch with the new files. Trying again settles it.
function Switch-Branch([string]$Name) {
    foreach ($try in 1..5) {
        & git checkout $Name
        if ($LASTEXITCODE -eq 0 -and (& git branch --show-current) -eq $Name) { return }
        Start-Sleep -Seconds 2
    }
    throw "'$Name' branch par nahi ja paye. 'git status' dekhein, kuch nahi bheja gaya."
}

# Runs bash lines on the server. Sent as base64 so that no quote or line ending gets changed on the way.
function Invoke-Server([string]$Lines) {
    $packed = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($Lines.Replace("`r", "") + "`n"))
    $answer = & ssh -i $SshKey -o BatchMode=yes -o ConnectTimeout=20 $Server "echo $packed | base64 -d | bash"
    if ($LASTEXITCODE -ne 0) { throw "Server par command nahi chali. Internet aur SSH key ($SshKey) dekhein." }
    return $answer
}

# The branch that is to be sent: given by name, or the one you are on.
function Get-WorkBranch([string]$Branch) {
    if (-not $Branch) { $Branch = (& git branch --show-current) }
    if ($Branch -eq "main" -or $Branch -eq "test") {
        throw "Aap '$Branch' par hain. Apni feature branch ka naam dein: -Branch feature/kaam-ka-naam"
    }
    & git rev-parse --verify --quiet "refs/heads/$Branch" | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "Branch '$Branch' nahi mili." }
    if (& git status --porcelain --untracked-files=no) { throw "Kuch badlaav commit nahi hue. Pehle: git add <files>; git commit -m `"...`"" }
    return $Branch
}

# Merges the branch into main or test and pushes it. A conflict or a refused push leaves the branch as it was.
function Send-Branch([string]$Target, [string]$Branch) {
    Switch-Branch $Target
    Invoke-Git merge --ff-only "origin/$Target"
    if (& git rev-list "origin/$Target..$Target") {
        throw "Aapke computer ke '$Target' mein aise commits hain jo GitHub par nahi. Pehle unhe dekhein: git log origin/$Target..$Target"
    }
    $before = (& git rev-parse HEAD)
    & git merge --no-edit $Branch
    if ($LASTEXITCODE -ne 0) {
        & git merge --abort
        throw "Merge mein takraav (conflict) hai, kuch nahi bheja. Claude se kahein: '$Branch' ko '$Target' mein merge karo."
    }
    & git push origin $Target
    if ($LASTEXITCODE -ne 0) {
        & git reset --hard $before | Out-Null
        throw "Push nahi hua, '$Target' pehle jaisa hai."
    }
}

# Asks Coolify to build and start the app again, and waits for the result.
function Publish-App($App) {
    Write-Host "Server par redeploy shuru (kuch minute lagte hain)..." -ForegroundColor Cyan
    $queue = @'
docker exec coolify php artisan tinker --execute='$a=App\Models\Application::where("uuid","__APP__")->firstOrFail(); $d=Illuminate\Support\Str::lower(Illuminate\Support\Str::random(24)); queue_application_deployment(application: $a, deployment_uuid: $d, is_api: true); echo "QUEUED:".$d.PHP_EOL;'
'@
    $answer = (Invoke-Server ($queue.Replace("__APP__", $App.Id))) -join "`n"
    if ($answer -notmatch "QUEUED:([a-z0-9]{24})") { throw "Coolify ne redeploy nahi liya: $answer" }
    $wait = @'
for i in $(seq 1 120); do
  s=$(docker exec coolify-db psql -U coolify -d coolify -tAc "select status from application_deployment_queues where deployment_uuid='__D__'")
  case "$s" in finished|failed|cancelled-by-user) break;; esac
  sleep 10
done
echo "STATUS:$s"
'@
    $status = (Invoke-Server ($wait.Replace("__D__", $Matches[1]))) -join "`n"
    if ($status -notmatch "STATUS:finished") { throw "Redeploy pura nahi hua ($status). Coolify ke Deployment Logs dekhein." }
    Write-Host "Redeploy ho gaya." -ForegroundColor Green
}

function Test-Site([string]$Url) {
    foreach ($try in 1..18) {
        try {
            if ((Invoke-WebRequest "$Url/health" -UseBasicParsing -TimeoutSec 10).StatusCode -eq 200) {
                Write-Host "Chal raha hai: $Url" -ForegroundColor Green
                return
            }
        } catch {}
        Start-Sleep -Seconds 5
    }
    Write-Host "Dhyan: $Url/health jawab nahi de raha. Browser mein kholkar dekhein." -ForegroundColor Yellow
}
