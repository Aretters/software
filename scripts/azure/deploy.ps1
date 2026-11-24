<#
.SYNOPSIS
  建立或更新 Azure App Service（Linux、Node 24），並部署目前 git HEAD 的程式。

.DESCRIPTION
  - 只上傳「已提交」的檔案（git archive），因此 .env.local、credentials/、node_modules 不會被上傳。
  - 機敏值（Google OAuth client secret）只在加上 -ConfigureGoogle 時以隱藏輸入讀取，直接寫入
    App Service 應用程式設定，不會寫進任何檔案或版本控制。
  - 需要先安裝 Azure CLI 並以本人帳號執行 az login。

.EXAMPLE
  ./scripts/azure/deploy.ps1 -AppName my-buzzer-123 -ResourceGroup buzzer-rg -Location japaneast -Sku F1 -ConfigureGoogle
.EXAMPLE
  # 之後只更新程式
  ./scripts/azure/deploy.ps1 -AppName my-buzzer-123 -ResourceGroup buzzer-rg -SkipInfra
#>
[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)][ValidatePattern('^[a-z0-9][a-z0-9-]{1,58}[a-z0-9]$')][string]$AppName,
  [Parameter(Mandatory = $true)][string]$ResourceGroup,
  [string]$Location = 'japaneast',
  [ValidateSet('F1', 'B1', 'B2', 'S1', 'P0V3')][string]$Sku = 'B1',
  [string]$PlanName = "$AppName-plan",
  [string]$SpreadsheetIds,
  [switch]$ConfigureGoogle,
  [switch]$SkipInfra
)
$ErrorActionPreference = 'Stop'

function Invoke-Az {
  & az @args
  if ($LASTEXITCODE -ne 0) { throw "Azure CLI 指令失敗：az $($args -join ' ')" }
}

if (-not (Get-Command az -ErrorAction SilentlyContinue)) {
  throw '找不到 Azure CLI。請先安裝：winget install -e --id Microsoft.AzureCLI，然後執行 az login'
}
$previous = $ErrorActionPreference
$ErrorActionPreference = 'Continue'
& az account show --output none 2>$null
$signedIn = $LASTEXITCODE -eq 0
$ErrorActionPreference = $previous
if (-not $signedIn) { throw '尚未登入 Azure。請先執行 az login' }

$root = (& git rev-parse --show-toplevel).Trim()
if ($LASTEXITCODE -ne 0) { throw '請在專案的 git repository 內執行' }
if (& git -C $root status --porcelain) {
  Write-Warning '有尚未提交的變更；部署只會包含已提交的內容（git HEAD）。'
}

$origin = "https://$AppName.azurewebsites.net"

if (-not $SkipInfra) {
  Write-Host "建立／確認資源群組 $ResourceGroup（$Location）…"
  Invoke-Az group create --name $ResourceGroup --location $Location --output none
  Write-Host "建立／確認 App Service 方案 $PlanName（Linux $Sku）…"
  Invoke-Az appservice plan create --name $PlanName --resource-group $ResourceGroup --location $Location --is-linux --sku $Sku --output none
  Write-Host "建立／確認網站 $AppName（Node 24）…"
  # 以清單查詢判斷是否存在；Windows PowerShell 5.1 在 Stop 模式下會把 az 的錯誤輸出當成終止錯誤。
  $existing = & az webapp list --resource-group $ResourceGroup --query "[?name=='$AppName'] | length(@)" --output tsv
  if ($existing -ne '1') {
    Invoke-Az webapp create --name $AppName --resource-group $ResourceGroup --plan $PlanName --runtime 'NODE:24-lts' --output none
  }

  # 單一執行個體：授權 state、權杖與收件 FIFO 都在記憶體，SQLite 為獨占鎖定。
  $settings = @(
    "PUBLIC_ORIGIN=$origin",
    'DATABASE_PATH=/home/data/classroom.sqlite',
    'SCM_DO_BUILD_DURING_DEPLOYMENT=true',
    'WEBSITES_ENABLE_APP_SERVICE_STORAGE=true'
  )
  if ($SpreadsheetIds) { $settings += "SHEETS_ALLOWED_SPREADSHEET_IDS=$SpreadsheetIds" }
  Invoke-Az webapp config appsettings set --name $AppName --resource-group $ResourceGroup --settings @settings --output none

  $alwaysOn = if ($Sku -eq 'F1') { 'false' } else { 'true' }
  Invoke-Az webapp config set --name $AppName --resource-group $ResourceGroup --startup-file 'npm start' --always-on $alwaysOn --http20-enabled true --min-tls-version 1.2 --output none
  $health = Join-Path ([IO.Path]::GetTempPath()) "$AppName-health.json"
  Set-Content -Path $health -Value '{"healthCheckPath": "/healthz"}' -Encoding ascii
  try { Invoke-Az webapp config set --name $AppName --resource-group $ResourceGroup --generic-configurations "@$health" --output none }
  catch { Write-Warning "健康檢查設定失敗（F1 免費方案可能不支援），略過：$($_.Exception.Message)" }
  finally { Remove-Item $health -Force -Confirm:$false -ErrorAction SilentlyContinue }
  Invoke-Az webapp update --name $AppName --resource-group $ResourceGroup --https-only true --output none
}

# 006 組密碼操作簽章：至少 32 bytes 隨機值，只存在 App Service 設定；已存在時保留原值（重啟後仍需一致）。
$intentKey = & az webapp config appsettings list --name $AppName --resource-group $ResourceGroup --query "[?name=='OPERATION_INTENT_KEY'] | length(@)" --output tsv
if ($intentKey -ne '1') {
  $bytes = New-Object byte[] 32
  [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
  $hex = -join ($bytes | ForEach-Object { $_.ToString('x2') })
  try { Invoke-Az webapp config appsettings set --name $AppName --resource-group $ResourceGroup --settings "OPERATION_INTENT_KEY=$hex" --output none }
  finally { $hex = $null }
  Write-Host '已建立 OPERATION_INTENT_KEY（值未顯示）。'
}

if ($ConfigureGoogle) {
  Write-Host "Google Cloud OAuth 用戶端類型須為「網頁應用程式」，已授權的重新導向 URI：$origin/oauth/google/callback"
  Write-Host "若要使用 006 Google 歷史登入，同一用戶端再加入：$origin/oauth/identity/callback（或另設 GOOGLE_IDENTITY_CLIENT_ID／SECRET）"
  $clientId = Read-Host 'Google OAuth Client ID'
  $secret = Read-Host 'Google OAuth Client Secret（輸入不顯示）' -AsSecureString
  $plain = [Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR($secret))
  try {
    Invoke-Az webapp config appsettings set --name $AppName --resource-group $ResourceGroup --settings "GOOGLE_OAUTH_CLIENT_ID=$clientId" "GOOGLE_OAUTH_CLIENT_SECRET=$plain" --output none
  } finally {
    $plain = $null
  }
}

$zip = Join-Path ([IO.Path]::GetTempPath()) "$AppName-deploy.zip"
if (Test-Path $zip) { Remove-Item $zip -Force -Confirm:$false }
Write-Host '打包已提交的程式（git archive）…'
& git -C $root archive --format=zip --output $zip HEAD
if ($LASTEXITCODE -ne 0) { throw 'git archive 失敗' }
try {
  Write-Host '上傳並於 Azure 安裝相依套件、建置前端（約需數分鐘）…'
  Invoke-Az webapp deploy --name $AppName --resource-group $ResourceGroup --src-path $zip --type zip --timeout 900000
} finally {
  Remove-Item $zip -Force -Confirm:$false -ErrorAction SilentlyContinue
}

Write-Host ''
Write-Host "完成。老師：$origin/teacher"
Write-Host "      學生：$origin/student"
Write-Host "健康檢查：$origin/healthz"
