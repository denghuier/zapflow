/**
 * O mesmo cliente não vira dois (achados do teste com cliques reais, 08/12/2026):
 * - Telefone: cadastro na mão "31 96666-2222" e a mensagem do WhatsApp "5531966662222" são a mesma pessoa;
 *   número antigo que o WhatsApp entrega sem o 9 ("553177773333") também. Cadastro repetido com outro formato: 409.
 *   Telefone curto ("123"): recusado.
 * - Pedidos: duas clientes "Ana Paula" não veem os pedidos uma da outra na ficha. Pedido antigo sem vínculo
 *   continua aparecendo pelo nome quando só há uma pessoa com aquele nome.
 * - Envio repetido: a mesma mensagem do atendente para o mesmo cliente em poucos segundos sai uma vez só.
 *   node scripts/test-mesmo-cliente.mjs
 */
import assert from 'node:assert/strict';
import { startTestServer } from './lib/servidor-de-teste.mjs';
import { variantesDoTelefone, telefoneParaGuardar } from '../server/telefone.mjs';

// Regras do telefone, sem servidor.
assert.equal(telefoneParaGuardar('138 0000 0001'), '8613800000001');
assert.equal(telefoneParaGuardar('0138 0000 0001'), '8613800000001', '去掉前导 0');
assert.equal(telefoneParaGuardar('+1 415 555 0123'), '14155550123', '带 + 表示用户指定了国家码');
assert.equal(telefoneParaGuardar('8613800000001'), '8613800000001');
assert.ok(variantesDoTelefone('8613800000001').includes('13800000001'), '带 86 的号码能找到不带 86 的形式');
assert.ok(variantesDoTelefone('13800000001').includes('8613800000001'), '不带 86 能找到带 86 的形式');
assert.ok(!variantesDoTelefone('12345').includes('8612345'), '非法号码不扩展');

const { api, base, stop } = await startTestServer();
const ok = async (p, init) => {
  const r = await api(p, init);
  assert.ok(r.status < 300, `${init?.method || 'GET'} ${p} → ${r.status} ${r.text}`);
  return r.json;
};
const contatos = async () => {
  const j = (await api('/api/contacts')).json;
  return Array.isArray(j) ? j : j.contacts || [];
};
try {
  await ok('/api/settings/auto-reply', { method: 'POST', body: { enabled: false } });
  const info = (await api('/api/whatsapp/webhook-info')).json;
  const url = `${base}${info.path}${info.path.includes('?') ? '&' : '?'}token=${encodeURIComponent(info.token)}`;
  let n = 0;
  const chega = async (tel, nome, texto) => {
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ entry: [{ changes: [{ value: { contacts: [{ wa_id: tel, profile: { name: nome } }], messages: [{ from: tel, id: `wamid.mesmo.${++n}`, text: { body: texto } }] } }] }] }),
    });
    assert.equal(r.status, 200);
  };

  // 手动录入（不带 86）；随后通过 WhatsApp（带 86）发消息。
  const joana = await ok('/api/customers', { method: 'POST', body: { name: 'Joana', phone: '138 0000 0001' } });
  assert.equal(joana.phone, '8613800000001', '按 WhatsApp 格式保存');
  await chega('8613800000001', 'Joana Zap', 'Oi, sou a Joana!');
  const joanas = (await contatos()).filter((c) => String(c.phone).endsWith('3800000001'));
  assert.equal(joanas.length, 1, '消息落到已登记的乔安娜身上');
  assert.equal(joanas[0].name, 'Joana', '团队填写的名字保留');

  // 同一号码的其他格式再次登记：409 冲突，并提示已有联系人。
  for (const tel of ['(138) 0000-0001', '+86 138 0000 0001', '8613800000001', '13800000001']) {
    const r = await api('/api/customers', { method: 'POST', body: { name: 'Joana de novo', phone: tel } });
    assert.equal(r.status, 409, `${tel} → ${r.status}`);
    assert.match(r.json.error, /Joana/);
  }
  // 旧接口也保持一致。
  assert.equal((await api('/api/contacts', { method: 'POST', body: { name: 'Joana API', phone: '13800000001' } })).status, 409);
  // 号码太短。
  assert.equal((await api('/api/customers', { method: 'POST', body: { name: 'Curto', phone: '123' } })).status, 400);

  // 带前导 0 的写法归一化后也是同一个人。
  const bia = await ok('/api/customers', { method: 'POST', body: { name: 'Bia', phone: '0138 0000 0002' } });
  assert.equal(bia.phone, '8613800000002', '前导 0 被去掉并补上 86');
  await chega('8613800000002', 'Bia', 'Oi');
  const depois = (await contatos()).filter((c) => String(c.phone).endsWith('3800000002'));
  assert.equal(depois.length, 1, '同一个号码还是同一个人');
  assert.equal(depois[0].id, bia.id);
  const msgsBia = (await api(`/api/contacts/${bia.id}/messages`)).json;
  assert.equal((Array.isArray(msgsBia) ? msgsBia : msgsBia.messages).filter((m) => m.sender === 'client').length, 1);
  await chega('8613800000002', 'Bia', 'Oi de novo');
  const bias = (await contatos()).filter((c) => String(c.phone).endsWith('3800000002'));
  assert.equal(bias.length, 1, '再发一次消息：仍是同一个人');
  assert.equal(bias[0].id, bia.id);

  // 两个"Ana Paula"：一个人的订单不出现在另一个人的档案里。
  const a1 = await ok('/api/customers', { method: 'POST', body: { name: 'Ana Paula', phone: '138 0000 0011' } });
  const a2 = await ok('/api/customers', { method: 'POST', body: { name: 'ana paula ', phone: '138 0000 0012' } });
  await ok('/api/orders', { method: 'POST', body: { contact_id: a1.id, item_name: 'Limpeza de pele', total_amount: 250 } });
  await ok('/api/orders', { method: 'POST', body: { customer_name: 'Ana Paula', item_name: 'Avulso sem vínculo', total_amount: 90 } });
  const f1 = await ok(`/api/customers/${a1.id}/360`);
  const f2 = await ok(`/api/customers/${a2.id}/360`);
  assert.deepEqual(f1.orders.map((o) => o.item_name), ['Limpeza de pele'], '第一个只看到自己的订单');
  assert.equal(f2.orders.length, 0, '第二个看不到任何人的订单');
  // 姓名唯一：没有关联的旧订单仍然留在档案里。
  const bruno = await ok('/api/customers', { method: 'POST', body: { name: 'Bruno Único', phone: '138 0000 0013' } });
  await ok('/api/orders', { method: 'POST', body: { customer_name: 'Bruno Único', item_name: 'Pedido antigo', total_amount: 40 } });
  assert.deepEqual((await ok(`/api/customers/${bruno.id}/360`)).orders.map((o) => o.item_name), ['Pedido antigo']);

  // Envio repetido (Enter duas vezes, clique duplo, rede lenta).
  const enviar = (texto) => api(`/api/contacts/${joana.id}/send`, { method: 'POST', body: { text: texto, mode: 'human' } });
  const [e1, e2] = await Promise.all([enviar('Seu horário é amanhã às 9h'), enviar('Seu horário é amanhã às 9h')]);
  assert.equal(e1.status, 200);
  assert.equal(e2.status, 200);
  assert.equal([e1.json.repetida, e2.json.repetida].filter(Boolean).length, 1, 'uma das duas foi reconhecida como repetida');
  await enviar('Qualquer dúvida me chama');
  const humanas = ((await api(`/api/contacts/${joana.id}/messages`)).json.messages || (await api(`/api/contacts/${joana.id}/messages`)).json).filter((m) => m.sender === 'human');
  assert.deepEqual(humanas.map((m) => m.body), ['Seu horário é amanhã às 9h', 'Qualquer dúvida me chama'], 'a repetida não foi salva nem enviada');

  console.log('Mesmo cliente (telefone, homônimas, envio repetido): ok');
} finally {
  await stop();
}

// 按电话在界面上搜索：格式化输入、粘贴、带或不带 86。
const { carregarTs } = await import('./lib/carregar-ts.mjs');
const { telefoneCasaComBusca } = await carregarTs('src/lib/busca-telefone.ts');
assert.equal(telefoneCasaComBusca('8613800000001', '138 0000 0001'), true, '粘贴格式化号码');
assert.equal(telefoneCasaComBusca('8613800000001', '+86 138 0000 0001'), true);
assert.equal(telefoneCasaComBusca('8613800000001', '0001'), true, '按尾号搜索');
assert.equal(telefoneCasaComBusca('13800000001', '138 0000 0001'), true, '不带 86 也能匹配');
assert.equal(telefoneCasaComBusca('8613800000001', 'Joana'), false, '文字不是电话');
assert.equal(telefoneCasaComBusca('8613800000001', '01'), false, '两位数字太短');
console.log('Busca pelo telefone: ok');
