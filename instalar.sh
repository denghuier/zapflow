#!/usr/bin/env bash
# ZapFlow OS 安装程序（macOS 和 Linux）。
# 1. 检查 Node.js：未安装则安装；版本过旧则更新（通过 nvm，无需 sudo）。
# 2. 安装依赖并构建界面。
# 用法：./instalar.sh
set -u

MINIMO="22.13.0"
NVM_VERSAO="v0.40.3"
LOG="$(mktemp "${TMPDIR:-/tmp}/zapflow-instalar.XXXXXX")"

verde() { printf '\033[32m%s\033[0m\n' "$1"; }
amarelo() { printf '\033[33m%s\033[0m\n' "$1"; }
passo() { printf '\n\033[1m▸ %s\033[0m\n' "$1"; }

falhou() {
  printf '\n\033[31m✖ %s\033[0m\n' "$1"
  shift
  for linha in "$@"; do printf '  %s\n' "$linha"; done
  printf '\n  错误详情已保存到：%s\n' "$LOG"
  printf '  有疑问？请把此文件发到群里：https://chat.whatsapp.com/Ls9XNiIPoM0LmLYgsHRfPV\n\n'
  exit 1
}

# "22.13.0" >= "22.13.0" ?
versao_ok() {
  local atual="${1#v}" a b c x y z
  IFS=. read -r a b c <<<"$atual"
  IFS=. read -r x y z <<<"$MINIMO"
  a=${a:-0}; b=${b:-0}; c=${c:-0}
  if ((a != x)); then ((a > x)); return; fi
  if ((b != y)); then ((b > y)); return; fi
  ((c >= z))
}

carregar_nvm() {
  export NVM_DIR="${NVM_DIR:-$HOME/.nvm}"
  # shellcheck disable=SC1091
  [ -s "$NVM_DIR/nvm.sh" ] && . "$NVM_DIR/nvm.sh" >/dev/null 2>&1
  command -v nvm >/dev/null 2>&1
}

instalar_node() {
  local acao="$1" # "instalar" 或 "atualizar"
  # 仅用于界面显示：把逻辑动作值映射为中文
  local acao_texto="安装"
  [ "$acao" = "atualizar" ] && acao_texto="更新"
  if ! carregar_nvm; then
    passo "正在下载 nvm（Node 版本管理器，仅安装在你的用户目录下，无需 sudo）"
    if command -v curl >/dev/null 2>&1; then
      curl -fsSL "https://raw.githubusercontent.com/nvm-sh/nvm/$NVM_VERSAO/install.sh" | bash >>"$LOG" 2>&1
    elif command -v wget >/dev/null 2>&1; then
      wget -qO- "https://raw.githubusercontent.com/nvm-sh/nvm/$NVM_VERSAO/install.sh" | bash >>"$LOG" 2>&1
    else
      falhou "无法${acao_texto} Node：缺少用于下载的 curl（或 wget）。" \
        "请安装 curl，或直接从 https://nodejs.org 下载 Node LTS，" \
        "关闭并重新打开终端，然后再次运行 ./instalar.sh。"
    fi
    carregar_nvm || falhou "无法${acao_texto} Node：nvm 安装失败。" \
      "请直接从 https://nodejs.org 下载 Node LTS，" \
      "关闭并重新打开终端，然后再次运行 ./instalar.sh。"
  fi

  passo "正在下载 Node.js LTS（可能需要 1 到 2 分钟）"
  if ! nvm install --lts >>"$LOG" 2>&1; then
    falhou "无法${acao_texto} Node.js。" \
      "通常是网络不稳定或磁盘空间不足。请稍后重试。" \
      "如果仍然失败，请从 https://nodejs.org 下载 Node LTS，然后再次运行 ./instalar.sh。"
  fi
  nvm alias default 'lts/*' >>"$LOG" 2>&1
  nvm use default >>"$LOG" 2>&1
  hash -r
  local nova
  nova="$(node -v 2>/dev/null)"
  if [ -z "$nova" ] || ! versao_ok "$nova"; then
    falhou "Node 已下载，但终端仍在使用其他版本（${nova:-无}）。" \
      "请关闭并重新打开终端，然后再次运行 ./instalar.sh。" \
      "如果错误依旧，请卸载旧版 Node，并从 https://nodejs.org 安装 LTS 版本。"
  fi
  verde "✓ Node.js $nova 已就绪。"
  amarelo "  之后新开的终端会自动使用正确版本。如果某个命令提示 'node: command not found'，请关闭并重新打开终端。"
}

cd "$(dirname "$0")" || falhou "未找到 ZapFlow 文件夹。"
printf '\033[1mZapFlow OS · 安装程序\033[0m\n'

# ── 1. Node.js ─────────────────────────────────────────────
passo "正在检查 Node.js（需要 $MINIMO 或更高版本）"
carregar_nvm || true
if command -v node >/dev/null 2>&1; then
  ATUAL="$(node -v)"
  if versao_ok "$ATUAL"; then
    verde "✓ Node.js $ATUAL 版本符合要求。"
  else
    amarelo "你的 Node.js 是 $ATUAL，对 ZapFlow 来说版本过旧。我将进行更新。"
    instalar_node "atualizar"
  fi
else
  amarelo "未找到 Node.js，我将进行安装。"
  instalar_node "instalar"
fi

# ── 2. 依赖与界面 ────────────────────────────────────────────
passo "正在安装依赖 (npm ci)"
npm ci >>"$LOG" 2>&1 || falhou "npm ci 失败。" \
  "请检查网络后再次运行 ./instalar.sh。" \
  "如果仍然失败，请删除 node_modules 文件夹后重试。"
verde "✓ 依赖已安装。"

passo "正在构建界面 (npm run build)"
npm run build >>"$LOG" 2>&1 || falhou "界面构建失败。" "请再次运行 ./instalar.sh；如果仍然失败，请把日志发到群里。"
verde "✓ 界面已就绪。"

rm -f "$LOG"
printf '\n\033[32m\033[1m✓ ZapFlow 已安装。\033[0m\n'
printf '  启动方式：\033[1mnpm start\033[0m 并访问 http://127.0.0.1:4180\n\n'
