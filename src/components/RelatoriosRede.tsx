// Relatórios da Central: cada unidade (ou empresa) mês a mês, com ranking,
// comparação com o mês anterior e planilha para baixar.
import React, { useEffect, useMemo, useState } from 'react';
import { BarChart3, CalendarCheck, Crown, Download, Gauge, History } from 'lucide-react';
import { Barras, Kpi, KpiGrade, Painel, Ranking } from './ui/Kit';
import { useRede } from '../lib/rede';
import { reais } from './FinanceiroRede';

type Mes = { mes: string; receita: number | null; despesa: number | null; resultado: number | null; vendas: number | null; vendasValor: number | null; novos: number | null; conversas: number | null };
// Tons de tinta para séries: do preto ao cinza claro (a cor da empresa vira só a bolinha).
const TINTAS = ['#111318', '#4b5160', '#8a909c', '#b9bec7', '#d9dce2', '#2f3440', '#6b7180'];
const tinta = (i: number) => TINTAS[i % TINTAS.length];

type Linha = { id: string; nome: string; empresaId: string; empresa: string; cor: string; cidade: string; serie: Mes[]; unidades?: number };
type Metrica = 'receita' | 'resultado' | 'vendasValor' | 'vendas' | 'novos' | 'conversas';

const METRICAS: { id: Metrica; rotulo: string; dinheiro: boolean }[] = [
  { id: 'receita', rotulo: '收入', dinheiro: true },
  { id: 'resultado', rotulo: '结果', dinheiro: true },
  { id: 'vendasValor', rotulo: '销售额（¥）', dinheiro: true },
  { id: 'vendas', rotulo: '销售数量', dinheiro: false },
  { id: 'novos', rotulo: '新客户', dinheiro: false },
  { id: 'conversas', rotulo: '对话', dinheiro: false },
];
const NOME_MES = ['1月', '2月', '3月', '4月', '5月', '6月', '7月', '8月', '9月', '10月', '11月', '12月'];
const rotuloMes = (m: string) => `${NOME_MES[Number(m.slice(5, 7)) - 1]}${m.slice(5, 7) === '01' ? `/${m.slice(2, 4)}` : ''}`;
const CAMPOS: (keyof Mes)[] = ['receita', 'despesa', 'resultado', 'vendas', 'vendasValor', 'novos', 'conversas'];

/** Soma as séries de várias unidades; um mês fica vazio só se todas estiverem vazias. */
function somarSeries(ls: Linha[], meses: string[]): Mes[] {
  return meses.map((mes, i) => {
    const out = { mes } as Mes;
    for (const c of CAMPOS) {
      const vs = ls.map((l) => l.serie[i]?.[c] as number | null).filter((v) => v !== null && v !== undefined) as number[];
      (out as Record<string, unknown>)[c] = vs.length ? vs.reduce((a, b) => a + b, 0) : null;
    }
    return out;
  });
}

/** Quanto o mês atual fecha se continuar no ritmo de hoje. */
function noRitmo(v: number) {
  const h = new Date();
  const dias = new Date(h.getFullYear(), h.getMonth() + 1, 0).getDate();
  return (v / Math.max(1, h.getDate())) * dias;
}

function baixarCsv(linhas: Linha[], meses: string[]) {
  const cab = ['企业', '门店', '城市', '月份', '收入', '支出', '结果', '销售数量', '销售额', '新客户', '对话'];
  const num = (v: number | null) => (v === null ? '' : String(Math.round(v * 100) / 100).replace('.', ','));
  // Nome que começa com = + - @ vira fórmula na planilha: ganha um apóstrofo (número puro fica).
  const esc = (t: string) => {
    const s = /^[=+\-@\t\r]/.test(t) && !/^[+-]?\d[\d.,\s]*$/.test(t) ? `'${t}` : t;
    return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const rows = [cab.join(';')];
  for (const l of linhas)
    meses.forEach((m, i) => {
      const s = l.serie[i];
      rows.push([l.empresa, l.unidades ? `全部（${l.unidades}）` : l.nome, l.cidade, m, num(s.receita), num(s.despesa), num(s.resultado), num(s.vendas), num(s.vendasValor), num(s.novos), num(s.conversas)].map((x) => esc(String(x))).join(';'));
    });
  // BOM para o Excel abrir acentos certinho.
  const blob = new Blob(['﻿' + rows.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `zapflow-relatorio-${meses[0]}-a-${meses[meses.length - 1]}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

export function RelatoriosRede() {
  const rede = useRede();
  const [n, setNCru] = useState<number>(() => Number(localStorage.getItem('zf-rel-meses')) || 6);
  const [metrica, setMetricaCru] = useState<Metrica>(() => (localStorage.getItem('zf-rel-metrica') as Metrica) || 'receita');
  const [por, setPor] = useState<'unidade' | 'empresa'>('unidade');
  const [empresa, setEmpresa] = useState('');
  const [dados, setDados] = useState<{ meses: string[]; unidades: Linha[] } | null>(null);
  const [erro, setErro] = useState('');
  const [foco, setFoco] = useState<number | null>(null);
  const setN = (v: number) => (localStorage.setItem('zf-rel-meses', String(v)), setNCru(v));
  const setMetrica = (v: Metrica) => (localStorage.setItem('zf-rel-metrica', v), setMetricaCru(v));

  useEffect(() => {
    let vivo = true;
    setErro('');
    fetch(`/api/rede/relatorios?meses=${n}`)
      .then(async (r) => {
        const j = await r.json();
        if (!r.ok) throw new Error(j.error || '无法加载报表。');
        if (vivo) setDados(j);
      })
      .catch((e) => vivo && setErro((e as Error).message));
    return () => {
      vivo = false;
    };
  }, [n]);

  const meses = dados?.meses || [];
  const doFiltro = useMemo(() => (dados?.unidades || []).filter((l) => !empresa || l.empresaId === empresa), [dados, empresa]);
  const linhas: Linha[] = useMemo(
    () =>
      por === 'empresa'
        ? [...new Set(doFiltro.map((l) => l.empresaId))].map((id) => {
            const ls = doFiltro.filter((l) => l.empresaId === id);
            return { id, nome: ls[0].empresa, empresaId: id, empresa: ls[0].empresa, cor: ls[0].cor, cidade: '', serie: somarSeries(ls, meses), unidades: ls.length };
          })
        : doFiltro,
    [doFiltro, por, meses]
  );
  const total = useMemo(() => somarSeries(doFiltro, meses), [doFiltro, meses]);
  const def = METRICAS.find((m) => m.id === metrica)!;
  const fmt = (v: number | null) => (v === null ? '—' : def.dinheiro ? reais(v) : Math.round(v).toLocaleString('zh-CN'));
  const valor = (s: Mes | undefined) => (s ? (s[metrica] as number | null) : null);

  // Ranking pelo mês atual no ritmo; posição do mês passado para a setinha.
  const ult = meses.length - 1;
  const ranking = useMemo(() => {
    const pos = (i: number) => {
      const ord = [...linhas].filter((l) => valor(l.serie[i]) !== null).sort((a, b) => (valor(b.serie[i]) as number) - (valor(a.serie[i]) as number));
      return new Map(ord.map((l, k) => [l.id, k + 1]));
    };
    const agora = pos(ult);
    const antes = pos(ult - 1);
    return { agora, antes, ordem: [...linhas].sort((a, b) => (agora.get(a.id) ?? 999) - (agora.get(b.id) ?? 999)) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linhas, metrica, ult]);

  const empresasCom = rede.empresas.filter((e) => (dados?.unidades || []).some((l) => l.empresaId === e.id));
  const atual = valor(total[ult]);
  const passado = valor(total[ult - 1]);
  const ritmo = atual === null ? null : noRitmo(atual);
  const variacao = ritmo !== null && passado ? ((ritmo - passado) / Math.abs(passado)) * 100 : null;
  const maxTotal = Math.max(1, ...total.map((s) => Math.abs(valor(s) || 0)), Math.abs(ritmo || 0));
  const maxCelula = Math.max(1, ...linhas.flatMap((l) => l.serie.map((s) => Math.abs(valor(s) || 0))));
  const melhor = ranking.ordem.find((l) => valor(l.serie[ult]) !== null);
  const semDado = linhas.length > 0 && total.every((s) => valor(s) === null);

  if (erro) return <div className="pg-vazio">{erro}</div>;
  if (!dados) return <div className="pg-vazio">正在生成门店报表…</div>;
  if (!dados.unidades.length) return <div className="pg-vazio">你的职位无法查看任何门店的报表。</div>;

  const pf = foco ?? ult;
  return (
    <div className="rl">
      <div className="ct-barra">
        <div className="ct-pilulas is-filtro" role="radiogroup" aria-label="对比指标">
          {METRICAS.map((m) => (
            <button key={m.id} type="button" role="radio" aria-checked={metrica === m.id} className={metrica === m.id ? 'is-on' : ''} onClick={() => setMetrica(m.id)}>
              {m.rotulo}
            </button>
          ))}
        </div>
        <span className="fr-controles">
          <div className="ct-pilulas is-filtro" role="radiogroup" aria-label="时间段">
            {[3, 6, 12].map((v) => (
              <button key={v} type="button" role="radio" aria-checked={n === v} className={n === v ? 'is-on' : ''} onClick={() => setN(v)}>
                {v} 个月
              </button>
            ))}
          </div>
          <button type="button" className="ct-btn is-escuro" onClick={() => baixarCsv(por === 'empresa' ? linhas : doFiltro, meses)}>
            <Download size={15} aria-hidden /> 表格
          </button>
        </span>
      </div>

      <div className="ct-barra">
        <div className="ct-pilulas is-filtro" role="radiogroup" aria-label="企业">
          <button type="button" role="radio" aria-checked={!empresa} className={!empresa ? 'is-on' : ''} onClick={() => setEmpresa('')}>
            全部
          </button>
          {empresasCom.map((e) => (
            <button key={e.id} type="button" role="radio" aria-checked={empresa === e.id} className={empresa === e.id ? 'is-on' : ''} onClick={() => setEmpresa(e.id)}>
              <i style={{ background: e.cor }} aria-hidden /> {e.nome}
            </button>
          ))}
        </div>
        <div className="ct-pilulas is-filtro" role="radiogroup" aria-label="分组">
          <button type="button" role="radio" aria-checked={por === 'unidade'} className={por === 'unidade' ? 'is-on' : ''} onClick={() => setPor('unidade')}>
            按门店
          </button>
          <button type="button" role="radio" aria-checked={por === 'empresa'} className={por === 'empresa' ? 'is-on' : ''} onClick={() => setPor('empresa')}>
            按企业
          </button>
        </div>
      </div>

      {semDado ? (
        <div className="pg-vazio">你的职位无法在这些门店查看“{def.rotulo}”。</div>
      ) : (
        <>
          <KpiGrade min={210}>
            <Kpi icon={CalendarCheck} rotulo={`${rotuloMes(meses[ult])} 至今`} valor={fmt(atual)} sub={`本月第 ${new Date().getDate()} 天`} />
            <Kpi icon={Gauge} destaque rotulo="按当前节奏，本月预计" valor={fmt(ritmo)} delta={variacao} sub={`对比 ${rotuloMes(meses[ult - 1] || meses[0])} 的 ${fmt(passado)}`} />
            <Kpi icon={History} rotulo={`${rotuloMes(meses[ult - 1] || meses[0])} 整月`} valor={fmt(passado)} serie={total.map((s) => valor(s) || 0)} />
            <Kpi icon={Crown} rotulo={`${rotuloMes(meses[ult])} 领先者`} valor={melhor ? melhor.nome : '—'} sub={melhor ? fmt(valor(melhor.serie[ult])) : '暂无数据'} />
          </KpiGrade>

          <div className="k-grade-paineis">
            <Painel icon={BarChart3} tom="escuro" titulo={`${def.rotulo}按月`} sub={`${por === 'empresa' ? '各企业' : '各门店'}堆叠 · 条纹为当月节奏`} span={2}>
              <Barras
                empilhar
                series={linhas.map((l, i) => ({ nome: l.nome, tom: 'escuro' as const, cor: tinta(i) }))}
                pontos={[
                  ...meses.map((m, i) => ({ rotulo: rotuloMes(m), valores: linhas.map((l) => Math.max(0, valor(l.serie[i]) || 0)) })),
                  ...(ritmo !== null && atual !== null && ritmo > atual ? [{ rotulo: '节奏', valores: [ritmo], tracejado: true }] : []),
                ]}
                fmt={(v) => fmt(v)}
                altura={240}
              />
            </Painel>
            <Painel icon={Crown} titulo={`${rotuloMes(meses[ult])} 排名`} sub="按本月节奏">
              <Ranking
                fmt={(v) => fmt(v)}
                itens={ranking.ordem.map((l) => {
                  const a = valor(l.serie[ult]);
                  return { rotulo: l.nome, sub: por === 'empresa' ? `${l.unidades} 家门店` : l.empresa, valor: a === null ? 0 : noRitmo(a), cor: 'var(--tinta-1)' };
                })}
              />
            </Painel>
          </div>

          <section className="ct-painel rl-tabela" aria-label="逐月排名">
            <header className="fr-painel-cab">
              <h2>逐月排名</h2>
              <small>按 {rotuloMes(meses[ult])} 排序。颜色越深表示表中数值越大。</small>
            </header>
            <div className="rl-rolagem">
              <table>
                <thead>
                  <tr>
                    <th scope="col">#</th>
                    <th scope="col">{por === 'empresa' ? '企业' : '门店'}</th>
                    {meses.map((m, i) => (
                      <th key={m} scope="col" className={i === ult ? 'is-atual' : ''}>
                        {rotuloMes(m)}
                      </th>
                    ))}
                    <th scope="col">对比上月</th>
                  </tr>
                </thead>
                <tbody>
                  {ranking.ordem.map((l) => {
                    const pAgora = ranking.agora.get(l.id);
                    const pAntes = ranking.antes.get(l.id);
                    const sobe = pAgora && pAntes ? pAntes - pAgora : 0;
                    const a = valor(l.serie[ult]);
                    const b = valor(l.serie[ult - 1]);
                    const d = a !== null && b ? ((noRitmo(a) - b) / Math.abs(b)) * 100 : null;
                    return (
                      <tr key={l.id}>
                        <td className="rl-pos">
                          <b className="num">{pAgora ?? '—'}</b>
                          {sobe !== 0 && <small className={sobe > 0 ? 'is-sobe' : 'is-desce'}>{sobe > 0 ? `↑${sobe}` : `↓${-sobe}`}</small>}
                        </td>
                        <th scope="row">
                          <span className="fr-nome">
                            <i style={{ background: l.cor }} aria-hidden />
                            <span>
                              <strong>{l.nome}</strong>
                              <small>{por === 'empresa' ? `${l.unidades} 家门店` : l.empresa}</small>
                            </span>
                          </span>
                        </th>
                        {l.serie.map((s, i) => {
                          const v = valor(s);
                          const k = v === null ? 0 : Math.abs(v) / maxCelula;
                          return (
                            <td key={s.mes} className={`rl-celula num ${i === ult ? 'is-atual' : ''} ${v !== null && v < 0 ? 'is-neg' : ''}`} style={{ ['--k' as string]: k.toFixed(3), ['--cor' as string]: v !== null && v < 0 ? '#e11d48' : '#111318' }}>
                              {fmt(v)}
                            </td>
                          );
                        })}
                        <td className={`num rl-delta ${d === null ? '' : d >= 0 ? 'is-sobe' : 'is-desce'}`}>{d === null ? '—' : `${d >= 0 ? '+' : ''}${Math.round(d)}%`}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="ct-vazio fr-nota">
              当月仍在进行中：与上月的对比按当前节奏计算（若保持此节奏本月会达到多少）。收入和支出按支付日期统计；销售按成交日期统计。
            </p>
          </section>
        </>
      )}
    </div>
  );
}
