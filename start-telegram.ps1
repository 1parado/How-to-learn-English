$ErrorActionPreference = 'Stop'

$projectRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $projectRoot

if (-not $env:TELEGRAM_BOT_TOKEN) {
  throw "Missing TELEGRAM_BOT_TOKEN environment variable."
}

if (-not $env:TELEGRAM_WEBHOOK_SECRET) {
  $env:TELEGRAM_WEBHOOK_SECRET = [guid]::NewGuid().ToString('N')
  Write-Host "TELEGRAM_WEBHOOK_SECRET not set. Generated one for this session." -ForegroundColor Yellow
}

if (-not $env:TELEGRAM_PORT) {
  $env:TELEGRAM_PORT = '3457'
}

if (-not $env:TELEGRAM_HOST) {
  $env:TELEGRAM_HOST = '0.0.0.0'
}

$ngrokLogPath = Join-Path $projectRoot '.ngrok.log'

$proxyUrl = if ($env:HTTPS_PROXY) { $env:HTTPS_PROXY } elseif ($env:https_proxy) { $env:https_proxy } else { $null }
if ($proxyUrl) {
  Write-Host "Using proxy: $proxyUrl" -ForegroundColor Cyan
}

$ngrokCmd = Get-Command ngrok -ErrorAction SilentlyContinue
if (-not $ngrokCmd) {
  $fallbackNgrok = Join-Path $env:LOCALAPPDATA 'Microsoft\WinGet\Packages\Ngrok.Ngrok_Microsoft.Winget.Source_8wekyb3d8bbwe\ngrok.exe'
  if (Test-Path $fallbackNgrok) {
    $ngrokExe = $fallbackNgrok
  } else {
    throw "ngrok not found. Install it first or add it to PATH."
  }
} else {
  $ngrokExe = $ngrokCmd.Source
}

$existingNgrok = Get-Process ngrok -ErrorAction SilentlyContinue | Select-Object -First 1
if ($existingNgrok) {
  Write-Host "Stopping existing ngrok process (PID $($existingNgrok.Id)) to avoid stale API ports..." -ForegroundColor Yellow
  Get-Process ngrok -ErrorAction SilentlyContinue | Stop-Process -Force
  Start-Sleep -Milliseconds 800
}

Write-Host "Starting ngrok tunnel on port $($env:TELEGRAM_PORT)..." -ForegroundColor Cyan
if (Test-Path $ngrokLogPath) {
  Remove-Item $ngrokLogPath -Force
}

$ngrokWrapperPath = Join-Path $projectRoot '.start-ngrok.ps1'
$wrapperContent = @"
`$env:HTTP_PROXY = ''
`$env:http_proxy = ''
`$env:HTTPS_PROXY = ''
`$env:https_proxy = ''
& '$ngrokExe' http $($env:TELEGRAM_PORT) --log='$ngrokLogPath'
"@
Set-Content -Path $ngrokWrapperPath -Value $wrapperContent -Encoding ASCII

$ngrokProcess = Start-Process -FilePath powershell -ArgumentList @('-ExecutionPolicy', 'Bypass', '-File', $ngrokWrapperPath) -WorkingDirectory $projectRoot -PassThru

$ngrokApi = $null
for ($i = 0; $i -lt 20; $i++) {
  Start-Sleep -Milliseconds 500
  try {
    $listeners = Get-NetTCPConnection -State Listen -OwningProcess $ngrokProcess.Id -ErrorAction Stop |
      Where-Object { $_.LocalAddress -eq '127.0.0.1' -and $_.LocalPort -ge 4040 -and $_.LocalPort -le 4050 } |
      Sort-Object LocalPort

    if ($listeners) {
      $ngrokApi = "http://127.0.0.1:$($listeners[0].LocalPort)/api/tunnels"
      break
    }
  } catch {
  }
}

$publicUrl = $null
for ($i = 0; $i -lt 20; $i++) {
  Start-Sleep -Milliseconds 750
  if ($ngrokApi) {
    try {
      $tunnels = Invoke-RestMethod -Uri $ngrokApi -TimeoutSec 2
      $httpsTunnel = $tunnels.tunnels | Where-Object { $_.public_url -like 'https://*' } | Select-Object -First 1
      if ($httpsTunnel) {
        $publicUrl = $httpsTunnel.public_url
        break
      }
    } catch {
    }
  }

  if (-not $publicUrl -and (Test-Path $ngrokLogPath)) {
    $logMatch = Select-String -Path $ngrokLogPath -Pattern 'url=(https://\S+)' | Select-Object -Last 1
    if ($logMatch) {
      $publicUrl = $logMatch.Matches[0].Groups[1].Value
      break
    }
  }
}

if (-not $publicUrl) {
  $configPath = Join-Path $env:LOCALAPPDATA 'ngrok\ngrok.yml'
  if (-not (Test-Path $configPath)) {
    throw "ngrok config not found at $configPath. Run 'ngrok config add-authtoken <your-token>' first, then rerun this command."
  }
  if (Test-Path $ngrokLogPath) {
    $tail = Get-Content -Path $ngrokLogPath -Tail 20 | Out-String
    throw "Unable to detect ngrok public URL. Recent ngrok log:`n$tail"
  }
  throw "Unable to detect ngrok public URL."
}

$env:TELEGRAM_WEBHOOK_URL = "$publicUrl/telegram/webhook"

Write-Host ""
Write-Host "Telegram webhook URL:" -ForegroundColor Green
Write-Host "  $($env:TELEGRAM_WEBHOOK_URL)"
Write-Host ""
Write-Host "Starting Telegram bot..." -ForegroundColor Green

node telegram-bot.js
