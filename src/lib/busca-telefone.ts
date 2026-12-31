// 按输入或粘贴的手机号搜索客户：
// "138 0000 0000"、"13000000000"、"0000" 或只输后四位 "8888"。
// 保存的号码是 WhatsApp 格式（带 86）：搜索只比较数字，并接受带或不带 86。

const so = (v: string) => v.replace(/\D/g, '');

/** 已保存的号码可能出现的形式（带或不带 86）。 */
function formas(telefone: string): string[] {
  const d = so(telefone);
  const lista = [d];
  if (/^861[3-9]\d{9}$/.test(d)) lista.push(d.slice(2));
  if (/^1[3-9]\d{9}$/.test(d)) lista.push(`86${d}`);
  return lista;
}

/** 搜索内容看起来像手机号（只含数字、空格和 + ( ) - .）并且匹配这个号码？ */
export function telefoneCasaComBusca(telefone: string | null | undefined, busca: string): boolean {
  const texto = busca.trim();
  if (!telefone || !/^[\d\s+().-]+$/.test(texto)) return false;
  const d = so(texto);
  if (d.length < 3) return false;
  return formas(telefone).some((f) => f.includes(d));
}
