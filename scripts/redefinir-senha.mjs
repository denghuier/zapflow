// 直接在本机数据库中重置 ZapFlow 管理员的密码。
// 适用于忘记密码的情况：仅在能访问运行 ZapFlow 的电脑/服务器时可用。
// 用法：npm run redefinir-senha            （询问账号和新密码，输入时不显示在屏幕上）
//      npm run redefinir-senha -- email@exemplo.com
// 所有已开启的会话都会被结束：需要在所有设备上重新登录。
import readline from 'node:readline';
import { uid } from '../server/db.mjs';
import { redeDb, migrarLoginParaRede } from '../server/rede.mjs';
import { hashPassword, validatePasswordStrength } from '../server/auth-security.mjs';

// 整个脚本只用一个读取器（多个读取器在通过管道输入时会丢失行）。
const tty = Boolean(process.stdin.isTTY);
const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: tty });
const lines = rl[Symbol.asyncIterator]();
let muted = false;
const write = rl._writeToOutput.bind(rl);
rl._writeToOutput = (s) => {
  if (!muted) write(s);
};

async function ask(question, { hidden = false } = {}) {
  process.stdout.write(question);
  muted = hidden && tty; // 不显示输入的密码
  const { value, done } = await lines.next();
  muted = false;
  if (hidden && tty) process.stdout.write('\n');
  return done ? '' : String(value).trim();
}

function finish(code = 0) {
  rl.close();
  process.exit(code);
}

// 账号存放在连锁网络数据库（data/rede.sqlite）中，登录读取的也是同一个库。
// 在尚未启动过服务器的旧安装中，先把账号复制过去。
migrarLoginParaRede();
const users = redeDb.prepare('SELECT id, name, email FROM auth_users ORDER BY created_at').all();
if (!users.length) {
  console.log('此 ZapFlow 中还没有账号。请在浏览器中打开面板创建第一个账号。');
  finish(0);
}

console.log('此 ZapFlow 的账号：');
users.forEach((u, i) => console.log(`  ${i + 1}. ${u.email} (${u.name})`));

let user = null;
const wanted = String(process.argv[2] || '').trim().toLowerCase();
if (wanted) {
  user = users.find((u) => u.email.toLowerCase() === wanted);
  if (!user) {
    console.error(`未找到账号 ${wanted}。`);
    finish(1);
  }
} else if (users.length === 1) {
  user = users[0];
} else {
  const n = Number(await ask('账号编号：'));
  user = users[n - 1];
  if (!user) {
    console.error('编号无效。');
    finish(1);
  }
}

console.log(`\n为 ${user.email} 设置新密码（至少 8 个字符，包含字母和数字）。`);
const password = await ask('新密码：', { hidden: true });
const err = validatePasswordStrength(password);
if (err) {
  console.error(err);
  finish(1);
}
const again = await ask('再次输入密码：', { hidden: true });
if (again !== password) {
  console.error('两次输入的密码不一致，未做任何修改。');
  finish(1);
}

const now = new Date().toISOString();
redeDb.prepare('UPDATE auth_users SET password_hash = ?, updated_at = ? WHERE id = ?').run(hashPassword(password), now, user.id);
const { changes } = redeDb.prepare('DELETE FROM auth_sessions WHERE user_id = ?').run(user.id);
redeDb.prepare('INSERT INTO auth_audit_log (id, event, email, ip, user_agent, detail, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(
  uid('aud'),
  'password_reset_local',
  user.email,
  'local',
  'scripts/redefinir-senha.mjs',
  `已在终端重置密码；已结束 ${changes} 个会话`,
  now
);

console.log(`\n✅ ${user.email} 的密码已修改。请使用新密码重新登录（电脑和手机上都需要）。`);
finish(0);
