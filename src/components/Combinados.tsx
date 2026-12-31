// Combinados com o cliente (V2): o que vale só para este cliente. A equipe e a IA leem antes de agir.
import React, { useCallback, useEffect, useState } from 'react';
import { CalendarClock, Check, Handshake, MessageSquareText, Pencil, Plus, UserCheck, Wallet, X } from 'lucide-react';
import { chamar } from '../lib/processos';

type Combinado = { id: string; tipo: string; tipoNome: string; texto: string; ativo: boolean; criadoPor: string; criadoEm: string };
type Resp = { combinados: Combinado[]; tipos: Record<string, string> };

const ICONE: Record<string, React.ReactNode> = {
  reuniao: <CalendarClock size={14} />,
  aprovacao: <UserCheck size={14} />,
  prazo: <CalendarClock size={14} />,
  pagamento: <Wallet size={14} />,
  contato: <MessageSquareText size={14} />,
  outro: <Handshake size={14} />,
};
const EXEMPLO: Record<string, string> = {
  reuniao: '每周二上午10点开双周会',
  aprovacao: '只在周五审批，需经张明和王强同意',
  prazo: '交付总是预留2天缓冲',
  pagamento: '每月15日通过账单付款',
  contato: '联系张明（财务），不要联系老板',
  outro: '上午9点前不要打电话',
};

export function Combinados({ clienteId }: { clienteId: string }) {
  const [r, setR] = useState<Resp | null>(null);
  const [erro, setErro] = useState('');
  const [form, setForm] = useState<{ id?: string; tipo: string; texto: string } | null>(null);
  const [pode, setPode] = useState(true);

  const carregar = useCallback(async () => {
    try {
      setR(await chamar<Resp>(`/api/contacts/${clienteId}/combinados`));
    } catch (e) {
      if ((e as { status?: number }).status === 403) setPode(false);
      setR(null);
    }
  }, [clienteId]);
  useEffect(() => {
    void carregar();
  }, [carregar]);
  if (!r || !pode) return null;

  const enviar = async (url: string, method: 'POST' | 'PUT', body: unknown) => {
    setErro('');
    try {
      setR(await chamar<Resp>(url, { method, body }));
      return true;
    } catch (e) {
      setErro(e instanceof Error ? e.message : '保存失败。');
      return false;
    }
  };

  return (
    <section className="cab-bloco cmb" aria-label="与客户的约定">
      <div className="cab-cabeca">
        <h3><Handshake size={15} /> 与客户的约定</h3>
        {!form && <button type="button" className="btn rdt-mini" onClick={() => setForm({ tipo: 'reuniao', texto: '' })}><Plus size={13} /> 新增约定</button>}
      </div>
      {erro && <p className="proposal-error" role="alert">{erro}</p>}
      {form && (
        <form
          className="cmb-form"
          onSubmit={async (e) => {
            e.preventDefault();
            const ok = form.id
              ? await enviar(`/api/contacts/${clienteId}/combinados/${form.id}`, 'PUT', { tipo: form.tipo, texto: form.texto })
              : await enviar(`/api/contacts/${clienteId}/combinados`, 'POST', form);
            if (ok) setForm(null);
          }}
        >
          <select className="input" aria-label="类型" value={form.tipo} onChange={(e) => setForm({ ...form, tipo: e.target.value })}>
            {Object.entries(r.tipos).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <input className="input" autoFocus required maxLength={500} aria-label="约定" placeholder={`例如：${EXEMPLO[form.tipo] || ''}`} value={form.texto} onChange={(e) => setForm({ ...form, texto: e.target.value })} />
          <button type="submit" className="btn btn-acao rdt-mini"><Check size={13} /> {form.id ? '保存' : '添加约定'}</button>
          <button type="button" className="btn btn-quieto rdt-mini" onClick={() => setForm(null)}>取消</button>
        </form>
      )}
      {r.combinados.length ? (
        <ul className="cmb-lista">
          {r.combinados.map((c) => (
            <li key={c.id}>
              <span className="cmb-tipo">{ICONE[c.tipo] || ICONE.outro} {c.tipoNome}</span>
              <span className="cmb-texto">{c.texto}</span>
              <span className="cmb-acoes">
                <button type="button" className="btn btn-quieto rdt-mini" aria-label={`编辑：${c.texto}`} onClick={() => setForm({ id: c.id, tipo: c.tipo, texto: c.texto })}><Pencil size={13} /></button>
                <button type="button" className="btn btn-quieto rdt-mini" aria-label={`结束：${c.texto}`} title="结束（保留在历史记录中）" onClick={() => enviar(`/api/contacts/${clienteId}/combinados/${c.id}`, 'PUT', { ativo: false })}><X size={13} /></button>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        !form && <p className="cab-vazio">暂无约定。例如：“只在周五审批”、“双周会议”、“联系张明”。团队和 AI 在行动前会先阅读这些约定。</p>
      )}
    </section>
  );
}
