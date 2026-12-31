import React, { useEffect, useMemo, useState } from 'react';
import { ArrowUpRight, Shuffle, Smartphone } from 'lucide-react';
import { abrirUnidade } from '../lib/rede';
import { minutosDesde, tempoDeEspera, type Pessoa } from './CentralAtendimento';

// Central da rede → WhatsApp: os números de cada unidade (no ar ou caídos),
// quem está esperando, os setores e quem da equipe está online.

type Numero = { id: string; nome: string; cor: string; telefone: string | null; status: string; provedor: string; oficial: boolean; padrao: boolean };
type Unidade = {
  id: string;
  nome: string;
  empresaId: string;
  empresa: string;
  cor: string;
  cidade: string;
  uf: string;
  numeros: Numero[];
  esperando: number;
  emAtendimento: number;
  naFila: number;
  maiorEspera: string | null;
  finalizadasHoje: number;
  distribuicao: boolean;
  equipe: Pessoa[];
  setores: { id: string | null; nome: string; cor: string; esperando: number; naFila: number }[];
};

const STATUS: Record<string, [string, string]> = {
  connected: ['在线', 'is-ok'],
  connecting: ['连接中…', 'is-aviso'],
  qr: ['等待扫码', 'is-aviso'],
  disconnected: ['离线', 'is-off'],
};

export function WhatsAppRede({ onToast }: { onToast: (m: string) => void }) {
  const [unidades, setUnidades] = useState<Unidade[] | null>(null);
  const [empresa, setEmpresa] = useState('');
  const [so, setSo] = useState<'todas' | 'problema'>('todas');
  useEffect(() => {
    let vivo = true;
    const ler = () =>
      fetch('/api/rede/whatsapp')
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => vivo && j && setUnidades(j.unidades))
        .catch(() => {});
    ler();
    const iv = setInterval(() => document.visibilityState === 'visible' && ler(), 20_000);
    return () => {
      vivo = false;
      clearInterval(iv);
    };
  }, []);

  const empresas = useMemo(() => {
    const m = new Map<string, { id: string; nome: string; cor: string }>();
    for (const u of unidades || []) m.set(u.empresaId, { id: u.empresaId, nome: u.empresa, cor: u.cor });
    return [...m.values()];
  }, [unidades]);
  const caida = (u: Unidade) => !u.numeros.length || u.numeros.some((n) => n.status !== 'connected');
  const lista = (unidades || [])
    .filter((u) => !empresa || u.empresaId === empresa)
    .filter((u) => so === 'todas' || caida(u))
    .sort((a, b) => Number(caida(b)) - Number(caida(a)) || b.esperando - a.esperando);

  if (!unidades) return <div className="pg-vazio">正在加载各门店的 WhatsApp…</div>;
  if (!unidades.length) return <div className="pg-vazio">您的职位无法查看任何门店的对话。</div>;

  const todos = unidades.flatMap((u) => u.numeros);
  const noAr = todos.filter((n) => n.status === 'connected').length;
  const soma = (k: 'esperando' | 'emAtendimento') => unidades.reduce((s, u) => s + u[k], 0);
  const online = new Set(unidades.flatMap((u) => u.equipe.filter((p) => p.online).map((p) => p.id))).size;
  const semNumero = unidades.filter((u) => !u.numeros.length).length;

  return (
    <div className="wr">
      <dl className="ct-kpis fr-kpis">
        <div>
          <dd className="num">
            {noAr}
            <small>/{todos.length}</small>
            {semNumero > 0 && <em className="ct-tag is-grave">{semNumero} 个未配置号码</em>}
          </dd>
          <dt>在线号码</dt>
        </div>
        <div>
          <dd className="num">{soma('esperando')}</dd>
          <dt>等待中的客户</dt>
        </div>
        <div>
          <dd className="num">{soma('emAtendimento')}</dd>
          <dt>接待中</dt>
        </div>
        <div>
          <dd className="num">{online}</dd>
          <dt>在线人员</dt>
        </div>
      </dl>

      <div className="ct-barra">
        <div className="ct-pilulas is-filtro" role="radiogroup" aria-label="企业">
          <button type="button" role="radio" aria-checked={!empresa} className={!empresa ? 'is-on' : ''} onClick={() => setEmpresa('')}>
            全部
          </button>
          {empresas.map((e) => (
            <button key={e.id} type="button" role="radio" aria-checked={empresa === e.id} className={empresa === e.id ? 'is-on' : ''} onClick={() => setEmpresa(e.id)}>
              <i style={{ background: e.cor }} aria-hidden /> {e.nome}
            </button>
          ))}
        </div>
        <div className="ct-pilulas is-filtro" role="radiogroup" aria-label="显示">
          <button type="button" role="radio" aria-checked={so === 'todas'} className={so === 'todas' ? 'is-on' : ''} onClick={() => setSo('todas')}>
            全部门店
          </button>
          <button type="button" role="radio" aria-checked={so === 'problema'} className={so === 'problema' ? 'is-on' : ''} onClick={() => setSo('problema')}>
            仅显示有离线号码的门店
          </button>
        </div>
      </div>

      {!lista.length && <div className="pg-vazio">这些门店的所有号码均在线。🎉</div>}
      <div className="wr-grade">
        {lista.map((u) => {
          const maior = minutosDesde(u.maiorEspera);
          const on = u.equipe.filter((p) => p.online);
          return (
            <section key={u.id} className={`wr-cartao ${caida(u) ? 'is-caida' : ''}`} style={{ '--cor': u.cor } as React.CSSProperties}>
              <header>
                <div>
                  <span className="wr-empresa">
                    <i aria-hidden /> {u.empresa}
                  </span>
                  <strong>{u.nome}</strong>
                  {u.cidade && <small>{[u.cidade, u.uf].filter(Boolean).join(' · ')}</small>}
                </div>
                <button type="button" className="ct-redondo" title="打开此门店的对话" aria-label={`打开 ${u.nome} 的对话`} onClick={() => abrirUnidade(u.id, 'inbox').catch((e) => onToast((e as Error).message))}>
                  <ArrowUpRight size={16} />
                </button>
              </header>

              <ul className="wr-numeros">
                {u.numeros.length ? (
                  u.numeros.map((n) => {
                    const [rotulo, tom] = STATUS[n.status] || STATUS.disconnected;
                    return (
                      <li key={n.id}>
                        <span className="wr-num-icone" style={{ color: n.cor }}>
                          <Smartphone size={15} />
                        </span>
                        <div>
                          <strong>
                            {n.nome}
                            {n.padrao && <em>默认</em>}
                          </strong>
                          <small>
                            {n.telefone || '无电话'} · {n.provedor}
                          </small>
                        </div>
                        <span className={`wr-status ${tom}`}>
                          <i aria-hidden /> {rotulo}
                        </span>
                      </li>
                    );
                  })
                ) : (
                  <li className="wr-sem">
                    此门店暂无号码。
                    <button type="button" className="ct-tag" onClick={() => abrirUnidade(u.id, 'connections').catch((e) => onToast((e as Error).message))}>
                      连接
                    </button>
                  </li>
                )}
              </ul>

              <div className="wr-fila">
                <div className={u.esperando ? 'is-quente' : ''}>
                  <b>{u.esperando}</b>
                  <small>等待中</small>
                </div>
                <div>
                  <b>{u.emAtendimento}</b>
                  <small>接待中</small>
                </div>
                <div>
                  <b>{u.finalizadasHoje}</b>
                  <small>今日已完成</small>
                </div>
              </div>
              <p className={`wr-dist ${u.distribuicao ? 'on' : ''}`}>
                <Shuffle size={13} /> {u.distribuicao ? '自动分配已开启' : '手动排队（各自认领）'}
              </p>
              {u.setores.length > 1 && (
                <div className="wr-setores">
                  {u.setores.map((s) => (
                    <span key={s.id ?? 'none'} style={{ '--cor': s.cor } as React.CSSProperties}>
                      {s.nome}
                      {s.esperando > 0 && <b>{s.esperando}</b>}
                    </span>
                  ))}
                </div>
              )}
              <footer>
                <span>
                  <i className={`wr-ponto ${on.length ? 'is-on' : ''}`} aria-hidden /> {on.length} / {u.equipe.length} 在线
                  {on.length > 0 && <small> · {on.slice(0, 3).map((p) => p.nome.split(' ')[0]).join(', ')}</small>}
                </span>
                {maior !== null && u.esperando > 0 && <span className={maior >= 30 ? 'is-atraso' : maior >= 10 ? 'is-aviso' : ''}>等待 {tempoDeEspera(maior)}</span>}
              </footer>
            </section>
          );
        })}
      </div>
    </div>
  );
}
