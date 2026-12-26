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
# The server shuts port 22 for 20-45 s after a few quick connections (its guard against password guessing). When the connection could
# not even be opened, nothing ran on the server, so it waits and tries again (4 tries). A command that started and failed is never sent twice.
# (Reusing one connection, ControlMaster, does not work on Windows: neither its own ssh nor Git's can do it.)
function Invoke-Server([string]$Lines) {
    $packed = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($Lines.Replace("`r", "") + "`n"))
    foreach ($try in 1..4) {
        $out = @(); $err = @()
        & ssh -i $SshKey -o BatchMode=yes -o ConnectTimeout=20 -o ServerAliveInterval=30 $Server "echo $packed | base64 -d | bash" 2>&1 | ForEach-Object {
            if ($_ -is [System.Management.Automation.ErrorRecord]) { $err += $_.ToString() } else { $out += $_ }
        }
        if ($LASTEXITCODE -eq 0) { return $out }
        $text = $err -join "`n"
        $notOpened = $text -match "connect to host .* (timed out|refused)|Connection timed out during banner exchange|Connection closed by .* port 22$"
        if (-not $notOpened -or $try -eq 4) {
            if ($text) { Write-Host $text -ForegroundColor Yellow }
            throw "Server par command nahi chali. Internet aur SSH key ($SshKey) dekhein."
        }
        Write-Host "Server ne abhi connection nahi liya (jaldi-jaldi login ki suraksha). 45 second baad dobara ($($try + 1)/4)..." -ForegroundColor Yellow
        Start-Sleep -Seconds 45
    }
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

# Asks Coolify to build and start the app again, and waits for the result: one connection for both, so the server's guard
# (see Invoke-Server) is not woken in the middle.
function Publish-App($App) {
    Write-Host "Server par redeploy shuru (kuch minute lagte hain)..." -ForegroundColor Cyan
    $job = @'
d=$(docker exec coolify php artisan tinker --execute='$a=App\Models\Application::where("uuid","__APP__")->firstOrFail(); $d=Illuminate\Support\Str::lower(Illuminate\Support\Str::random(24)); queue_application_deployment(application: $a, deployment_uuid: $d, is_api: true); echo "QUEUED:".$d.PHP_EOL;' | grep -o 'QUEUED:[a-z0-9]\{24\}' | cut -d: -f2)
if [ -z "$d" ]; then echo "NOT_QUEUED"; exit 0; fi
echo "QUEUED:$d"
for i in $(seq 1 120); do
  s=$(docker exec coolify-db psql -U coolify -d coolify -tAc "select status from application_deployment_queues where deployment_uuid='$d'")
  case "$s" in finished|failed|cancelled-by-user) break;; esac
  sleep 10
done
echo "STATUS:$s"
'@
    $answer = (Invoke-Server ($job.Replace("__APP__", $App.Id))) -join "`n"
    if ($answer -notmatch "QUEUED:[a-z0-9]{24}") { throw "Coolify ne redeploy nahi liya: $answer" }
    if ($answer -notmatch "STATUS:finished") { throw "Redeploy pura nahi hua ($answer). Coolify ke Deployment Logs dekhein." }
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
