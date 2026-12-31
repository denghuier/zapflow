import React, { useEffect, useState } from 'react';
import { Check, Copy, Pencil, Plus, Power, PowerOff, QrCode, Star, Trash2 } from 'lucide-react';
import { chamarRede } from '../lib/rede';

type Campo = { id: string; rotulo: string; secreto: boolean; opcional: boolean; exemplo: string; dica: string };
type Provedor = { id: string; nome: string; oficial: boolean; qr: boolean; campos: Campo[]; ondePegar: { texto: string; link: string } | null };
type Numero = {
  id: string;
  nome: string;
  cor: string;
  provedor: string;
  provedorNome: string;
  telefone: string | null;
  padrao: boolean;
  respostaAutomatica: boolean;
  assinar: boolean;
  config: Record<string, string>;
  segredos: Record<string, boolean>;
  status: 'connected' | 'connecting' | 'qr' | 'disconnected';
  qrDataUrl: string | null;
  erro: string | null;
  sessaoSalva: boolean;
  webhook: string | null;
  webhookOculto?: boolean;
};
type Form = { id?: string; nome: string; cor: string; provedor: string; config: Record<string, string>; respostaAutomatica: boolean; assinar: boolean };

const CORES = ['#16a34a', '#2563eb', '#9333ea', '#ea580c', '#db2777', '#0891b2', '#ca8a04', '#475569'];
const STATUS: Record<Numero['status'], string> = { connected: '已连接', connecting: '连接中…', qr: '请扫码', disconnected: '未连接' };

function telefoneBonito(t: string | null) {
  if (!t) return null;
  const d = t.replace(/\D/g, '');
  const m = d.match(/^55(\d{2})(\d{4,5})(\d{4})$/);
  return m ? `(${m[1]}) ${m[2]}-${m[3]}` : `+${d}`;
}

export function NumerosWhatsApp({ onToast }: { onToast: (m: string) => void }) {
  const [numeros, setNumeros] = useState<Numero[]>([]);
  const [provedores, setProvedores] = useState<Provedor[]>([]);
  const [carregado, setCarregado] = useState(false);
  const [form, setForm] = useState<Form | null>(null);
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [confirmarRemocao, setConfirmarRemocao] = useState<string | null>(null);

  async function carregar() {
    const r = await fetch('/api/whatsapp/numeros');
    if (!r.ok) return;
    const j = await r.json();
    setNumeros(j.numeros || []);
    setProvedores(j.provedores || []);
    setCarregado(true);
  }

  // Enquanto algum número está conectando ou mostrando QR, atualiza a cada 2s.
  const aguardando = numeros.some((n) => n.status === 'connecting' || n.status === 'qr');
  useEffect(() => {
    carregar().catch(() => {});
    const t = setInterval(() => carregar().catch(() => {}), aguardando ? 2000 : 10000);
    return () => clearInterval(t);
  }, [aguardando]);

  async function agir(fn: () => Promise<unknown>, ok?: string) {
    setOcupado(true);
    setErro('');
    try {
      await fn();
      await carregar();
      if (ok) onToast(ok);
      return true;
    } catch (e) {
      setErro((e as Error).message);
      return false;
    } finally {
      setOcupado(false);
    }
  }

  const prov = (id: string) => provedores.find((p) => p.id === id);
  const novo = (): Form => ({ nome: '', cor: CORES[numeros.length % CORES.length], provedor: 'baileys', config: {}, respostaAutomatica: true, assinar: false });

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (!form) return;
    const corpo = { nome: form.nome, cor: form.cor, provedor: form.provedor, config: form.config, respostaAutomatica: form.respostaAutomatica, assinar: form.assinar };
    const ok = await agir(async () => {
      const r = form.id ? await chamarRede(`/api/whatsapp/numeros/${form.id}`, 'PATCH', corpo) : await chamarRede<{ numero: Numero }>('/api/whatsapp/numeros', 'POST', corpo);
      // Número novo por QR: já começa a conectar para mostrar o QR.
      if (!form.id && form.provedor === 'baileys') await chamarRede(`/api/whatsapp/numeros/${(r as { numero: Numero }).numero.id}/conectar`, 'POST');
    }, form.id ? '号码已更新。' : '号码已创建。');
    if (ok) setForm(null);
  }

  async function copiar(texto: string) {
    try {
      await navigator.clipboard.writeText(texto);
      onToast('Webhook URL 已复制。');
    } catch {
      onToast('无法复制。');
    }
  }

  if (!carregado) return <div className="rede-vazio">正在加载号码…</div>;
  const provForm = form ? prov(form.provedor) : null;

  return (
    <div className="rede wa-numeros">
      <div className="rede-secao-topo">
        <div>
          <h2>WhatsApp 号码</h2>
          <p className="wa-sub">每个号码拥有独立连接：一个离线不影响其他号码。</p>
        </div>
        {!form && (
          <button className="btn btn-acao" type="button" data-guia="novo-numero" onClick={() => setForm(novo())}>
            <Plus size={16} /> 新建号码
          </button>
        )}
      </div>

      {erro && (
        <div className="rede-erro" role="alert">
          {erro}
        </div>
      )}

      {form && (
        <form className="rede-painel" onSubmit={salvar}>
          <h3>{form.id ? `编辑 ${form.nome || '号码'}` : '新建号码'}</h3>
          <div className="rede-form-grade">
            <label className="rede-campo rede-campo-2">
              <span>名称</span>
              <input className="input" autoFocus value={form.nome} placeholder="例如：销售、客服、中心门店" onChange={(e) => setForm({ ...form, nome: e.target.value })} />
            </label>
            <div className="rede-campo rede-campo-2">
              <span>颜色</span>
              <div className="rede-cores" role="radiogroup" aria-label="号码颜色">
                {CORES.map((c) => (
                  <button key={c} type="button" role="radio" aria-checked={form.cor === c} aria-label={c} className={`rede-cor ${form.cor === c ? 'on' : ''}`} style={{ background: c }} onClick={() => setForm({ ...form, cor: c })} />
                ))}
              </div>
            </div>
          </div>

          <h4>此号码的连接方式</h4>
          <div className="wa-provedores" role="radiogroup" aria-label="号码连接方式">
            {provedores.map((p) => (
              <button
                key={p.id}
                type="button"
                role="radio"
                aria-checked={form.provedor === p.id}
                className={`wa-provedor ${form.provedor === p.id ? 'on' : ''}`}
                onClick={() => setForm({ ...form, provedor: p.id, config: p.id === form.provedor ? form.config : {} })}
              >
                <strong>{p.nome}</strong>
                <small>{p.qr ? '使用手机扫码' : p.oficial ? '官方 API' : '通过 API'}</small>
              </button>
            ))}
          </div>

          {provForm && provForm.campos.length > 0 && (
            <div className="rede-form-grade" style={{ marginTop: 14 }}>
              {provForm.campos.map((c) => {
                const jaTem = form.id && c.secreto && numeros.find((n) => n.id === form.id)?.segredos[c.id];
                return (
                  <label key={c.id} className="rede-campo rede-campo-2">
                    <span>
                      {c.rotulo}
                      {c.opcional ? '（可选）' : ''}
                    </span>
                    <input
                      className="input mono"
                      type={c.secreto ? 'password' : 'text'}
                      autoComplete="off"
                      value={form.config[c.id] ?? ''}
                      placeholder={jaTem ? '••••••••（已保存；留空保持不变）' : c.exemplo}
                      onChange={(e) => setForm({ ...form, config: { ...form.config, [c.id]: e.target.value } })}
                    />
                    {c.dica && <small>{c.dica}</small>}
                  </label>
                );
              })}
            </div>
          )}
          {provForm?.ondePegar && (
            <p className="wa-onde">
              获取方式：{' '}
              <a href={provForm.ondePegar.link} target="_blank" rel="noreferrer">
                {provForm.ondePegar.texto}
              </a>
            </p>
          )}

          <div className="cargo-checks" style={{ marginTop: 14 }}>
            <label className="rede-check">
              <input type="checkbox" checked={form.respostaAutomatica} onChange={(e) => setForm({ ...form, respostaAutomatica: e.target.checked })} />
              <span>自动回复（欢迎语、规则和 AI）</span>
            </label>
            <label className="rede-check">
              <input type="checkbox" checked={form.assinar} onChange={(e) => setForm({ ...form, assinar: e.target.checked })} />
              <span>消息末尾附带客服姓名</span>
            </label>
          </div>

          <div className="rede-acoes">
            <button className="btn btn-quieto" type="button" onClick={() => setForm(null)}>
              取消
            </button>
            <button className="btn btn-acao" type="submit" disabled={ocupado}>
              {form.id ? '保存' : provForm?.qr ? '创建并显示二维码' : '创建号码'}
            </button>
          </div>
        </form>
      )}

      {!numeros.length && !form ? (
        <div className="rede-painel wa-vazio">
          <strong>暂无号码</strong>
          <span>添加此门店的第一个号码。您可以添加任意多个号码，各自独立配置。</span>
        </div>
      ) : (
        <ul className="wa-lista">
          {numeros.map((n) => {
            const viaQr = n.provedor === 'baileys';
            return (
              <li key={n.id} className="wa-numero" style={{ '--wa-cor': n.cor } as React.CSSProperties}>
                <div className="wa-numero-topo">
                  <span className="wa-bolinha" aria-hidden="true" />
                  <div className="rede-unidade-info">
                    <div className="rede-unidade-nome">
                      {n.nome}
                      {n.padrao && (
                        <span className="rede-selo">
                          <Star size={12} aria-hidden="true" /> 默认
                        </span>
                      )}
                    </div>
                    <div className="rede-unidade-local">
                      {n.provedorNome}
                      {telefoneBonito(n.telefone) ? <span className="num"> · {telefoneBonito(n.telefone)}</span> : null}
                      {!n.respostaAutomatica ? ' · 仅人工接待' : ''}
                      {n.assinar ? ' · 附带姓名' : ''}
                    </div>
                  </div>
                  <span className={`wa-status wa-status-${n.status}`}>{STATUS[n.status]}</span>
                </div>

                {n.erro && n.status !== 'connected' && <p className="wa-erro">{n.erro}</p>}

                {viaQr && n.status === 'qr' && n.qrDataUrl && (
                  <div className="wa-qr">
                    <img src={n.qrDataUrl} alt={`连接 ${n.nome} 的二维码`} width={220} height={220} />
                    <span>在手机上：WhatsApp → 已连接的设备 → 连接设备。</span>
                  </div>
                )}

                {n.webhookOculto && (
                  <div className="wa-webhook">
                    <span>Webhook 地址包含该号码的密码：仅拥有完整权限的用户可复制。</span>
                  </div>
                )}
                {n.webhook && (
                  <div className="wa-webhook">
                    <span>此号码的 Webhook 地址</span>
                    <button className="btn btn-quieto" type="button" onClick={() => copiar(`${window.location.origin}${n.webhook}`)}>
                      <Copy size={14} /> 复制
                    </button>
                  </div>
                )}

                <div className="wa-acoes">
                  {viaQr && (n.status === 'disconnected' ? (
                    <button className="btn" type="button" disabled={ocupado} onClick={() => agir(() => chamarRede(`/api/whatsapp/numeros/${n.id}/conectar`, 'POST'))}>
                      {n.sessaoSalva ? <Power size={14} /> : <QrCode size={14} />} {n.sessaoSalva ? '连接' : '生成二维码'}
                    </button>
                  ) : (
                    <button className="btn btn-quieto" type="button" disabled={ocupado} onClick={() => agir(() => chamarRede(`/api/whatsapp/numeros/${n.id}/desconectar`, 'POST'), `${n.nome} 已断开连接。`)}>
                      <PowerOff size={14} /> 断开连接
                    </button>
                  ))}
                  <button
                    className="btn btn-quieto"
                    type="button"
                    onClick={() => setForm({ id: n.id, nome: n.nome, cor: n.cor, provedor: n.provedor, config: { ...n.config }, respostaAutomatica: n.respostaAutomatica, assinar: n.assinar })}
                  >
                    <Pencil size={14} /> 编辑
                  </button>
                  {!n.padrao && (
                    <button className="btn btn-quieto" type="button" disabled={ocupado} onClick={() => agir(() => chamarRede(`/api/whatsapp/numeros/${n.id}/padrao`, 'POST'), `${n.nome} 已设为默认号码。`)}>
                      <Check size={14} /> 设为默认
                    </button>
                  )}
                  <button
                    className={`btn ${confirmarRemocao === n.id ? 'btn-perigo' : 'btn-quieto'}`}
                    type="button"
                    disabled={ocupado}
                    onClick={() => {
                      if (confirmarRemocao !== n.id) return setConfirmarRemocao(n.id);
                      setConfirmarRemocao(null);
                      agir(() => chamarRede(`/api/whatsapp/numeros/${n.id}`, 'DELETE'), `${n.nome} 已删除，对话记录仍会保留。`);
                    }}
                  >
                    <Trash2 size={14} /> {confirmarRemocao === n.id ? '确认删除' : '删除'}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
