// 客户手机号：同一个中国大陆手机号可能以多种形式出现：
// - 手动录入："138 0000 0000"（不带 86）
// - WhatsApp："8613800000000"（总是带国家码）
// 没有统一归一化的话，手动录入的客户会在第一条消息到来时被当成另一个人。

export const digitos = (v) => String(v ?? '').replace(/\D/g, '');

/** 中国大陆手机号：11 位，1 开头，第二位 3-9。 */
const CELULAR_CN = /^1[3-9]\d{9}$/;

/** 国内部分（11 位手机号），找不到返回 null。 */
function nacional(d) {
  if (d.startsWith('86') && d.length === 13 && CELULAR_CN.test(d.slice(2))) return d.slice(2);
  if (d.length === 11 && CELULAR_CN.test(d)) return d;
  return null;
}

/**
 * 保存手动录入的手机号：统一成 WhatsApp 格式（86 + 11 位）。
 * 以 "+" 开头表示用户自行指定了国家码，原样保留；带前导 0 的写法（如 0138...）会去掉 0。
 */
export function telefoneParaGuardar(bruto) {
  const texto = String(bruto ?? '').trim();
  let d = digitos(texto);
  if (texto.startsWith('+')) return d;
  if (d.startsWith('0') && d.length === 12) d = d.slice(1);
  if (CELULAR_CN.test(d)) return `86${d}`;
  if (d.startsWith('86') && d.length === 13 && CELULAR_CN.test(d.slice(2))) return d;
  return d;
}

/** 号码太短，不像真人号码（例如 "123"）。 */
export function telefoneIncompleto(bruto) {
  return digitos(bruto).length < 11;
}

/** 这个号码可能被保存的所有形式（带或不带 86）。 */
export function variantesDoTelefone(bruto) {
  const d = digitos(bruto);
  if (!d) return [];
  const formas = new Set([d]);
  const n = nacional(d);
  if (n) {
    formas.add(n);
    formas.add(`86${n}`);
  }
  return [...formas];
}

/**
 * 按电话找联系人，任意形式都找得到。先精确匹配，再找最早登记的。
 */
export function contatoPorTelefone(db, telefone, colunas = '*') {
  const d = digitos(telefone);
  if (!d) return null;
  const exato = db.prepare(`SELECT ${colunas} FROM contacts WHERE phone = ?`).get(d);
  if (exato) return exato;
  const formas = variantesDoTelefone(d).filter((x) => x !== d);
  if (!formas.length) return null;
  return db.prepare(`SELECT ${colunas} FROM contacts WHERE phone IN (${formas.map(() => '?').join(', ')}) ORDER BY created_at LIMIT 1`).get(...formas) || null;
}
