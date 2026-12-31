// 在 `npm install` / `npm ci` 之前运行（preinstall）。
// ZapFlow 使用 Node 内置的 SQLite（node:sqlite），该模块从 Node 22.13 起才无需标志位即可使用。
// 刻意不使用现代语法：需要能在旧版 Node 上运行，才能给出提示。
'use strict';

var MINIMO = [22, 13, 0];

function versao(texto) {
  return String(texto || '')
    .replace(/^v/, '')
    .split('.')
    .map(function (n) { return parseInt(n, 10) || 0; });
}

function atende(atual, minimo) {
  for (var i = 0; i < 3; i++) {
    if ((atual[i] || 0) > minimo[i]) return true;
    if ((atual[i] || 0) < minimo[i]) return false;
  }
  return true;
}

function main() {
  var atual = process.versions.node;
  if (atende(versao(atual), MINIMO)) return;
  var windows = process.platform === 'win32';
  var linhas = [
    '',
    '  ✖ Node.js ' + atual + ' 版本过旧，无法运行 ZapFlow。',
    '    需要 Node.js ' + MINIMO.join('.') + ' 或更高版本（推荐使用 LTS 版本）。',
    '',
    '    解决方法：',
    windows
      ? '    • 运行 ZapFlow 安装程序：powershell -ExecutionPolicy Bypass -File instalar.ps1'
      : '    • 运行 ZapFlow 安装程序：./instalar.sh',
    '      它会自动更新 Node，然后安装 ZapFlow。',
    '    • 或者从 https://nodejs.org 下载 Node LTS，关闭并重新打开终端后再运行一次。',
    '',
  ];
  console.error(linhas.join('\n'));
  process.exit(1);
}

if (require.main === module) main();
module.exports = { versao: versao, atende: atende, MINIMO: MINIMO };
