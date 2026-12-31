// "O que acontece quando é vendido" (V2, Fase 4): no editor do item do catálogo.
// Liga o item a um modelo de processo, mostra materiais e fornecedores e marca se é recorrente.
// Fica dentro do formulário do produto, então não usa <form>: cada mudança salva na hora.
import React, { useEffect, useState } from 'react';
import { Repeat, Workflow } from 'lucide-react';
import { chamar, reais } from '../lib/processos';
import { PacoteDoItem } from './Pacotes';

type QV = {
  modelo: { id: string; nome: string } | null;
  modelos: { id: string; nome: string }[];
  materiais: { nome: string; quantidade: number; unidade: string }[];
  fornecedores: { nome: string; precoCents: number; prazoDias: number; preferido: boolean }[];
  controlaEstoque: boolean;
  recorrente: boolean;
  recorrenciaDias: number | null;
};

export function QuandoVendido({ productId }: { productId: string }) {
  const [qv, setQv] = useState<QV | null>(null);
  const [erro, setErro] = useState('');
  const [salvo, setSalvo] = useState('');
  const [dias, setDias] = useState('30');
  useEffect(() => {
    chamar<QV>(`/api/catalog/quando-vendido/${productId}`)
      .then((r) => {
        setQv(r);
        setDias(String(r.recorrenciaDias || 30));
      })
      .catch(() => setQv(null));
  }, [productId]);
  if (!qv) return null;
  const salvar = async (body: Record<string, unknown>, msg: string) => {
    setErro('');
    setSalvo('');
    try {
      const r = await chamar<QV>(`/api/catalog/quando-vendido/${productId}`, { method: 'PUT', body });
      setQv(r);
      setSalvo(msg);
    } catch (e) {
      setErro(e instanceof Error ? e.message : '保存失败。');
    }
  };
  return (
    <fieldset className="qv" aria-label="何时售出">
      <legend><Workflow size={13} /> 何时售出</legend>
      <label className="qv-linha">
        <span>打开流程</span>
        <select className="input" value={qv.modelo?.id || ''} onChange={(e) => salvar({ modelo_id: e.target.value || null }, e.target.value ? '售出后，流程会按此模板自动打开。' : '售出后不打开任何流程。')}>
          <option value="">暂无（仅记录销售）</option>
          {qv.modelos.map((m) => <option key={m.id} value={m.id}>{m.nome}</option>)}
        </select>
      </label>
      <div className="qv-linha">
        <span>物料</span>
        <small>{qv.materiais.length ? `${qv.materiais.map((m) => `${String(m.quantidade).replace('.', ',')} ${m.unidade} ${m.nome}`).join(', ')}: 流程打开时从库存中预留。` : qv.controlaEstoque ? '商品本身直接从库存扣减。' : '暂无（请先在上方配置物料组合以预留物料）。'}</small>
      </div>
      <div className="qv-linha">
        <span>供应商</span>
        <small>{qv.fornecedores.length ? qv.fornecedores.map((f) => `${f.nome}${f.preferido ? '（首选）' : ''}: ${reais(f.precoCents)}, ${f.prazoDias} 天`).join(' · ') : '暂无关联到该商品的供应商。'}</small>
      </div>
      <div className="qv-linha">
        <span><Repeat size={12} /> 定期重复</span>
        <span className="qv-rec">
          <label className="pp-check"><input type="checkbox" checked={qv.recorrente} onChange={(e) => salvar({ recorrente: e.target.checked, recorrencia_dias: Number(dias) }, e.target.checked ? `每 ${dias} 天重复一次。` : '不重复。')} /> 客户会再次购买</label>
          {qv.recorrente && (
            <>
              每
              <input className="input qv-dias" type="number" min={1} max={3650} aria-label="天数" value={dias} onChange={(e) => setDias(e.target.value)} onBlur={() => Number(dias) !== qv.recorrenciaDias && salvar({ recorrente: true, recorrencia_dias: Number(dias) }, `每 ${dias} 天重复一次。`)} />
              天
            </>
          )}
        </span>
      </div>
      <PacoteDoItem productId={productId} />
      {erro && <p className="proposal-error" role="alert">{erro}</p>}
      {salvo && <p className="pp-ok" role="status">{salvo}</p>}
    </fieldset>
  );
}
