// CEP（邮政编码）：格式化与地址查询（服务端：/api/mapa/cep，BrasilAPI → ViaCEP）。
// 用于客户档案和门店登记。

export function digitosDoCep(valor: string) {
  return String(valor || '').replace(/\D/g, '').slice(0, 8);
}

export function mascaraCep(valor: string) {
  const d = digitosDoCep(valor);
  return d.length > 5 ? `${d.slice(0, 5)}-${d.slice(5)}` : d;
}

export type EnderecoDoCep = { cidade: string; uf: string; endereco: string };

/** 按邮编查询城市、州和"街道, 街区"。失败时抛错，消息可直接展示到界面。 */
export async function buscarCep(cep: string): Promise<EnderecoDoCep> {
  const d = digitosDoCep(cep);
  if (d.length !== 8) throw new Error('邮政编码必须为 8 位数字。');
  const r = await fetch(`/api/mapa/cep/${d}`);
  const out = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(out.error || '未找到该邮政编码。');
  return {
    cidade: String(out.cidade || ''),
    uf: String(out.uf || '').toUpperCase(),
    endereco: String(out.endereco || '').replace(/ · /g, ', '),
  };
}

/** 仅当字段为空或仍为上一次邮编填入的值时才替换：用户手动输入的内容保留。 */
export function podeTrocar(atual: string, doCepAnterior?: string) {
  return !String(atual || '').trim() || (doCepAnterior !== undefined && atual === doCepAnterior);
}
