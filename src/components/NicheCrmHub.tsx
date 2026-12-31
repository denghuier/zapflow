import React, { useMemo, useState } from 'react';
import { ArrowUpRight, Layers, Radar, Sparkles } from 'lucide-react';
import type { ApiCatalogItem, NichePlaybook } from '../types';

type Props = {
  playbooks: NichePlaybook[];
  catalog: ApiCatalogItem[];
  onOpenModule: (moduleId: string) => void;
  onFocusNicheApis: (nicheId: string) => void;
};

const MODULE_TAB: Record<string, string> = {
  tracking: 'tracking',
  customers: 'customers',
  kanban: 'kanban',
  inbox: 'inbox',
  catalog: 'catalog',
  meetings: 'meetings',
  cash: 'cash',
  workflow: 'workflow',
  agents: 'agents',
};

export function NicheCrmHub({ playbooks, catalog, onOpenModule, onFocusNicheApis }: Props) {
  const [activeId, setActiveId] = useState(playbooks[0]?.id || 'loja');
  const active = useMemo(
    () => playbooks.find((p) => p.id === activeId) || playbooks[0],
    [playbooks, activeId]
  );

  const nicheApis = useMemo(() => {
    if (!active) return [];
    const set = new Set(active.apis);
    return catalog.filter((c) => set.has(c.id) || (c.niches || []).includes(active.id));
  }, [active, catalog]);

  if (!active) {
    return (
      <section className="folha">
        <p style={{ color: 'var(--tinta-2)' }}>尚未加载任何行业方案。</p>
      </section>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <section className="folha" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div className="folha-titulo">
          <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Sparkles size={16} /> 按行业的 CRM 地图
          </span>
          <span className="selo selo-ok">{playbooks.length} 个行业</span>
        </div>
        <p style={{ margin: 0, fontSize: 13.5, color: 'var(--tinta-2)', maxWidth: 720 }}>
          在这里，每个行业都会展示完整的配套：线索从哪里来、需要哪些 CRM 模块、
          哪些 API 可以丰富客户档案，以及哪些 KPI 最重要。WhatsApp 是渠道——CRM 才是系统。
        </p>
        <div className="chip-bar" role="tablist" aria-label="选择行业">
          {playbooks.map((p) => (
            <button
              key={p.id}
              type="button"
              className={`chip ${p.id === active.id ? 'active' : ''}`}
              onClick={() => setActiveId(p.id)}
            >
              {p.name}
            </button>
          ))}
        </div>
      </section>

      <section
        className="folha"
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 14,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
          <div>
            <div className="bento-sub">行业方案</div>
            <h2 style={{ margin: '4px 0 6px', fontSize: 22, letterSpacing: '-0.03em' }}>{active.name}</h2>
            <p style={{ margin: 0, color: 'var(--tinta-2)', fontSize: 14, maxWidth: 640 }}>{active.promise}</p>
          </div>
          <button className="btn btn-acao" type="button" onClick={() => onFocusNicheApis(active.id)}>
            <Layers size={15} /> 查看该行业的 API
          </button>
        </div>

        <div className="grade-2" style={{ gap: 12 }}>
          <div className="folha" style={{ margin: 0, background: 'var(--superficie-2, transparent)' }}>
            <div className="folha-titulo">
              <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Radar size={15} /> 追踪（获客）
              </span>
            </div>
            <ul style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 6 }}>
              {active.tracking.map((t) => (
                <li key={t} style={{ fontSize: 13.5, color: 'var(--tinta-2)' }}>
                  {t}
                </li>
              ))}
            </ul>
            <button
              className="btn"
              type="button"
              style={{ marginTop: 12 }}
              onClick={() => onOpenModule('tracking')}
            >
              打开追踪 <ArrowUpRight size={14} />
            </button>
          </div>

          <div className="folha" style={{ margin: 0, background: 'var(--superficie-2, transparent)' }}>
            <div className="folha-titulo">该行业的销售漏斗</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {active.stages.map((s, i) => (
                <span key={s} className="selo" style={{ fontSize: 12 }}>
                  {i + 1}. {s}
                </span>
              ))}
            </div>
            <button className="btn" type="button" style={{ marginTop: 12 }} onClick={() => onOpenModule('kanban')}>
              打开销售漏斗 <ArrowUpRight size={14} />
            </button>
          </div>
        </div>

        <div>
          <div className="folha-titulo" style={{ marginBottom: 8 }}>
            该行业包含的模块
          </div>
          <div className="chip-bar">
            {(active.moduleDetails || []).map((m) => (
              <button
                key={m.id}
                type="button"
                className="chip"
                onClick={() => onOpenModule(MODULE_TAB[m.id] || 'dashboard')}
                title={m.blurb}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <div className="folha-titulo" style={{ marginBottom: 8 }}>
            关键指标
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {active.kpis.map((k) => (
              <span key={k} className="selo selo-info">
                {k}
              </span>
            ))}
          </div>
        </div>

        <div>
          <div className="folha-titulo" style={{ marginBottom: 8 }}>
            客户档案可获得的补充信息（数据增强）
          </div>
          <ul style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 6 }}>
            {active.enrichment.map((e) => (
              <li key={e} style={{ fontSize: 13.5, color: 'var(--tinta-2)' }}>
                {e}
              </li>
            ))}
          </ul>
        </div>

        <div>
          <div className="folha-titulo" style={{ marginBottom: 10 }}>
            APIs deste nicho（{nicheApis.length}）
          </div>
          <div className="api-grade">
            {nicheApis.map((api) => (
              <article key={api.id} className="api-card" style={{ minHeight: 0 }}>
                <strong style={{ fontSize: 14 }}>{api.name}</strong>
                <p style={{ fontSize: 13, color: 'var(--tinta-2)', margin: '6px 0' }}>
                  {api.crmUse || api.description}
                </p>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                  {(api.moduleLabels || []).map((m) => (
                    <span key={m} className="selo mono" style={{ fontSize: 10 }}>
                      {m}
                    </span>
                  ))}
                  {api.stable === false && <span className="selo selo-alerta">不稳定</span>}
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
