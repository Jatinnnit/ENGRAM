param([switch]$Detached)
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
$python = Join-Path $PSScriptRoot 'backend\.venv\Scripts\python.exe'
$root = if ($env:ENGRAM_DATA) { $env:ENGRAM_DATA } else { Join-Path $env:LOCALAPPDATA 'ENGRAM' }
$app = 'http://127.0.0.1:8765/'
$backend = $null
$frontend = $null

function Check-Port($port) {
    return [bool](Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue)
}

function Wait-Ready($url, $process, $headers) {
    for ($i = 0; $i -lt 90; $i++) {
        if ($process -and $process.HasExited) { throw "Process exited. Check the logs in $root." }
        try {
            $currentHeaders = if ($headers -is [scriptblock]) { & $headers } else { $headers }
            $response = Invoke-WebRequest -UseBasicParsing -Uri $url -Headers $currentHeaders -TimeoutSec 2
            if ($response.StatusCode -eq 200) { return }
        } catch { Start-Sleep -Milliseconds 500 }
    }
    throw "Timed out waiting for $url. Check ports 8765 and 8766 and the logs in $root."
}

try {
    $nodeVersion = node --version
    if ($nodeVersion -notmatch '^v(\d+)\.' -or [int]$Matches[1] -lt 24) { throw 'Install Node.js 24 with npm.' }
    Get-Command npm.cmd -ErrorAction Stop | Out-Null
    if (!(Test-Path $python)) {
        Write-Host 'Creating the Python environment...'
        if ((Get-Command py.exe -ErrorAction SilentlyContinue) -and
            ((py.exe -3.12 -c 'import sys; print(sys.version_info[:2] == (3,12))' 2>$null) -eq 'True')) {
            py.exe -3.12 -m venv backend\.venv
        } elseif ((python -c 'import sys; print(sys.version_info[:2] == (3,12))') -eq 'True') {
            python -m venv backend\.venv
        } else { throw 'Install Python 3.12.' }
        if ($LASTEXITCODE) { throw 'Could not create the virtual environment.' }
    }
    if ((& $python -c 'import sys; print(sys.version_info[:2] == (3,12))') -ne 'True') {
        throw 'Recreate backend\.venv with Python 3.12.'
    }
    $stamp = 'backend\.venv\requirements.sha256'
    $hash = (Get-FileHash backend\requirements.txt).Hash
    if (!(Test-Path $stamp) -or (Get-Content $stamp -Raw).Trim() -ne $hash) {
        Write-Host 'Installing the local CPU engine. The first installation may take several minutes.'
        & $python -m pip install -r backend\requirements.txt
        if ($LASTEXITCODE) { throw 'Python installation failed. Check internet access and available disk space.' }
        Set-Content -LiteralPath $stamp -Value $hash
    }
    $jsStamp = 'node_modules\.engram-lock.sha256'
    $jsHash = (Get-FileHash package-lock.json).Hash
    if (!(Test-Path 'node_modules\vite\bin\vite.js') -or !(Test-Path $jsStamp) -or (Get-Content $jsStamp -Raw).Trim() -ne $jsHash) {
        npm.cmd ci --include=dev
        if ($LASTEXITCODE) { throw 'npm ci failed.' }
        Set-Content -LiteralPath $jsStamp -Value $jsHash
    }
    New-Item -ItemType Directory -Path $root -Force | Out-Null
    if (!(Check-Port 8766)) {
        $backend = Start-Process -FilePath $python -ArgumentList '-m uvicorn backend.api:create_app --factory --host 127.0.0.1 --port 8766 --no-access-log' -WindowStyle Hidden -PassThru -RedirectStandardError (Join-Path $root 'engine.log')
    }
    $tokenPath = Join-Path $root 'engine.token'
    Wait-Ready 'http://127.0.0.1:8766/health' $backend {
        @{Origin=$app.TrimEnd('/'); 'X-Engram-Token'=(Get-Content -LiteralPath $tokenPath -Raw).Trim()}
    }
    if (!(Check-Port 8765)) {
        $frontend = Start-Process -FilePath 'node.exe' -ArgumentList 'node_modules/vite/bin/vite.js' -WindowStyle Hidden -PassThru -RedirectStandardError (Join-Path $root 'vite.log')
    }
    Wait-Ready $app $frontend @{}
    Wait-Ready ($app+'engine/health') $frontend @{'X-Engram-Request'='1'; 'Sec-Fetch-Site'='same-origin'}
    Write-Host "ENGRAM is running at $app"
    Start-Process $app
    if ($Detached) {
        $backend = $null
        $frontend = $null
        return
    }
    Write-Host 'Keep this window open. Press Enter to stop services started here.'
    Read-Host | Out-Null
} catch {
    Write-Host "ENGRAM startup failed. $($_.Exception.Message)" -ForegroundColor Red
    exit 1
} finally {
    foreach ($service in @($frontend,$backend)) {
        if ($service -and !$service.HasExited) { taskkill.exe /PID $service.Id /T /F | Out-Null }
    }
}
