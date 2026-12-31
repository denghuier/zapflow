# ZapFlow OS 安装程序（Windows）。
# 1. 检查 Node.js：未安装则安装；版本过旧则更新（通过 winget）。
# 2. 安装依赖并构建界面。
# 用法（在 ZapFlow 文件夹内打开 PowerShell）：
#   powershell -ExecutionPolicy Bypass -File instalar.ps1

$ErrorActionPreference = 'Continue' # 外部命令的错误通过 $LASTEXITCODE 检查
$Minimo = [version]'22.13.0'
$Log = Join-Path $env:TEMP ("zapflow-instalar-{0}.log" -f (Get-Date -Format 'yyyyMMdd-HHmmss'))

function Passo($t) { Write-Host "`n> $t" -ForegroundColor White }
function Ok($t) { Write-Host $t -ForegroundColor Green }
function Aviso($t) { Write-Host $t -ForegroundColor Yellow }
function Falhou($titulo, [string[]]$linhas) {
  Write-Host "`nX $titulo" -ForegroundColor Red
  foreach ($l in $linhas) { Write-Host "  $l" }
  Write-Host "`n  错误详情已保存到：$Log"
  Write-Host "  有疑问？请把此文件发到群里：https://chat.whatsapp.com/Ls9XNiIPoM0LmLYgsHRfPV`n"
  exit 1
}
function VersaoNode {
  $cmd = Get-Command node -ErrorAction SilentlyContinue
  if (-not $cmd) { return $null }
  try { return [version]((& node -v).TrimStart('v')) } catch { return $null }
}
function RecarregarPath {
  $env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User')
}
function InstalarNode($acao) {
  # 仅用于界面显示：把逻辑动作值映射为中文
  $acaoTexto = if ($acao -eq 'atualizar') { '更新' } else { '安装' }
  if (-not (Get-Command winget -ErrorAction SilentlyContinue)) {
    Falhou "无法${acaoTexto} Node：此 Windows 上没有 winget。" @(
      "请从 https://nodejs.org 下载 Node LTS（LTS 按钮），安装后，",
      "关闭并重新打开 PowerShell，再次运行安装程序。")
  }
  Passo "正在通过 winget 下载 Node.js LTS（可能会请求管理员权限）"
  if ($acao -eq 'atualizar') {
    & winget upgrade --id OpenJS.NodeJS.LTS -e --silent --accept-source-agreements --accept-package-agreements *>> $Log
    if ($LASTEXITCODE -ne 0) {
      # Node 是通过 winget 以外的方式安装的：直接覆盖安装 LTS。
      & winget install --id OpenJS.NodeJS.LTS -e --silent --accept-source-agreements --accept-package-agreements *>> $Log
    }
  } else {
    & winget install --id OpenJS.NodeJS.LTS -e --silent --accept-source-agreements --accept-package-agreements *>> $Log
  }
  RecarregarPath
  $nova = VersaoNode
  if (-not $nova -or $nova -lt $Minimo) {
    Falhou "无法${acaoTexto} Node.js（当前版本：$(if ($nova) { $nova } else { '无' })）。" @(
      "请关闭并重新打开 PowerShell，再次运行安装程序。",
      "如果仍然失败，请从 https://nodejs.org 下载 Node LTS 并手动安装。")
  }
  Ok "OK Node.js v$nova 已就绪。"
}

Set-Location $PSScriptRoot
Write-Host 'ZapFlow OS - 安装程序' -ForegroundColor White

# 1. Node.js
Passo "正在检查 Node.js（需要 $Minimo 或更高版本）"
$atual = VersaoNode
if ($atual -and $atual -ge $Minimo) {
  Ok "OK Node.js v$atual 版本符合要求。"
} elseif ($atual) {
  Aviso "你的 Node.js 是 v$atual，对 ZapFlow 来说版本过旧。我将进行更新。"
  InstalarNode 'atualizar'
} else {
  Aviso '未找到 Node.js，我将进行安装。'
  InstalarNode 'instalar'
}

# 2. 依赖与界面
Passo '正在安装依赖 (npm ci)'
& npm ci *>> $Log
if ($LASTEXITCODE -ne 0) { Falhou 'npm ci 失败。' @('请检查网络后再次运行安装程序。', '如果仍然失败，请删除 node_modules 文件夹后重试。') }
Ok 'OK 依赖已安装。'

Passo '正在构建界面 (npm run build)'
& npm run build *>> $Log
if ($LASTEXITCODE -ne 0) { Falhou '界面构建失败。' @('请再次运行安装程序；如果仍然失败，请把日志发到群里。') }
Ok 'OK 界面已就绪。'

Remove-Item $Log -ErrorAction SilentlyContinue
Write-Host "`nOK ZapFlow 已安装。" -ForegroundColor Green
Write-Host '  启动方式：运行 npm start 并访问 http://127.0.0.1:4180'
