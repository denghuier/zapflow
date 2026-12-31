import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Compass,
  Maximize2,
  Minimize2,
  RefreshCw,
  Search,
  Sparkles,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';

type MindNode = {
  id: string;
  label: string;
  blurb?: string;
  type?: string;
  group?: string;
  refTable?: string;
  refId?: string;
  routeTab?: string;
  degree?: number;
  meta?: Record<string, unknown>;
  updatedAt?: string;
};

type EdgeDetail = {
  id: string;
  src: string;
  dst: string;
  rel: string;
  label: string;
  weight?: number;
  evidence?: string;
};

type MindMapData = {
  title?: string;
  live?: boolean;
  nodes?: MindNode[];
  edges?: Array<[string, string] | [string, string, string]>;
  edgeDetails?: EdgeDetail[];
  stats?: { nodes: number; edges: number; byType?: Record<string, number> };
  legend?: string[];
};

const TYPE_META: Record<string, { label: string; colorVar: string; softVar: string; routeLabel: string }> = {
  contact: { label: '联系人', colorVar: 'var(--ok)', softVar: 'var(--pastel-menta-soft)', routeLabel: '在客户中打开' },
  campaign: { label: '来源', colorVar: 'var(--alerta)', softVar: 'var(--pastel-sol-soft)', routeLabel: '在追踪中打开' },
  product: { label: '商品', colorVar: 'var(--lilas)', softVar: 'var(--pastel-lilas-soft)', routeLabel: '在商品目录中打开' },
  proposal: { label: '提案', colorVar: 'var(--azul-eletrico)', softVar: 'var(--pastel-azul-soft)', routeLabel: '在提案中打开' },
  meeting: { label: '日程', colorVar: 'var(--azul-eletrico)', softVar: 'var(--pastel-azul-soft)', routeLabel: '在日程中打开' },
  agent: { label: '智能体', colorVar: 'var(--tinta-1)', softVar: 'var(--rebaixo)', routeLabel: '在智能体中打开' },
  result: { label: '销售', colorVar: 'var(--ok)', softVar: 'var(--pastel-menta-soft)', routeLabel: '在财务中打开' },
  need: { label: '消息', colorVar: 'var(--tinta-2)', softVar: 'var(--rebaixo)', routeLabel: '在对话中打开' },
  learning: { label: '学习记录', colorVar: 'var(--alerta)', softVar: 'var(--pastel-sol-soft)', routeLabel: '在查询中调查' },
  knowledge: { label: '品牌', colorVar: 'var(--tinta-2)', softVar: 'var(--rebaixo)', routeLabel: '在查询中调查' },
};

function cleanNodeLabel(raw?: string) {
  return String(raw || '')
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

const TYPE_ORDER = ['campaign', 'contact', 'agent', 'need', 'proposal', 'meeting', 'product', 'result', 'learning', 'knowledge'];

function typeInfo(type?: string) {
  return (
    TYPE_META[type || ''] || {
      label: type || '记录',
      colorVar: 'var(--tinta-2)',
      softVar: 'var(--rebaixo)',
      routeLabel: '打开模块',
    }
  );
}

/**
 * Layout determinístico por camadas/clusters com repulsão suave para evitar sobreposição.
 * Escala limpo mesmo com dezenas de nós.
 */
function computeGraphLayout(nodes: MindNode[], edges: EdgeDetail[]) {
  const width = 1040;
  const height = 560;
  const cx = width / 2;
  const cy = height / 2;
  const pos = new Map<string, { x: number; y: number; r: number }>();
  if (!nodes.length) return { width, height, pos };

  // Agrupa por tipo em setores angulares distintos para leitura natural
  const groups = new Map<string, MindNode[]>();
  for (const n of nodes) {
    const t = n.type || n.group || 'other';
    if (!groups.has(t)) groups.set(t, []);
    groups.get(t)!.push(n);
  }

  const presentTypes = [...groups.keys()].sort(
    (a, b) => (TYPE_ORDER.indexOf(a) === -1 ? 99 : TYPE_ORDER.indexOf(a)) - (TYPE_ORDER.indexOf(b) === -1 ? 99 : TYPE_ORDER.indexOf(b))
  );

  const sectorCount = Math.max(1, presentTypes.length);
  presentTypes.forEach((type, sIdx) => {
    const list = (groups.get(type) || []).sort((a, b) => (b.degree || 0) - (a.degree || 0));
    const isContacts = type === 'contact';
    const baseAngle = (sIdx / sectorCount) * Math.PI * 2 - Math.PI / 2;
    const span = (Math.PI * 2) / Math.max(sectorCount, 2) * 0.84;

    list.forEach((n, i) => {
      const r = Math.min(20, 12 + Math.min(5, n.degree || 0) * 1.4);
      if (isContacts && list.length <= 24) {
        const ang = (i / Math.max(list.length, 1)) * Math.PI * 2 - Math.PI / 2;
        const ring = i % 2 === 0 ? 145 : 215;
        pos.set(n.id, { x: cx + Math.cos(ang) * ring * 1.65, y: cy + Math.sin(ang) * ring * 0.92, r });
      } else {
        const layer = Math.floor(i / 5);
        const idxInLayer = i % 5;
        const countInLayer = Math.min(5, list.length - layer * 5);
        const frac = countInLayer === 1 ? 0.5 : idxInLayer / (countInLayer - 1);
        const ang = baseAngle - span / 2 + frac * span;
        const radius = 240 + layer * 88;
        pos.set(n.id, {
          x: cx + Math.cos(ang) * radius * 1.72,
          y: cy + Math.sin(ang) * radius * 0.95,
          r,
        });
      }
    });
  });

  // Relaxamento de forças com espaçamento amplo para leitura sem sobreposição
  const ids = nodes.map((n) => n.id);
  for (let iter = 0; iter < 54; iter++) {
    for (let i = 0; i < ids.length; i++) {
      const a = pos.get(ids[i])!;
      for (let j = i + 1; j < ids.length; j++) {
        const b = pos.get(ids[j])!;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy) || 0.01;
        const minDist = 112;
        if (dist < minDist) {
          const push = ((minDist - dist) / dist) * 0.42;
          a.x -= dx * push;
          a.y -= dy * push;
          b.x += dx * push;
          b.y += dy * push;
        }
      }
    }
    for (const e of edges) {
      const a = pos.get(e.src);
      const b = pos.get(e.dst);
      if (!a || !b) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy) || 1;
      const ideal = 168;
      if (dist > ideal) {
        const pull = ((dist - ideal) / dist) * 0.028;
        a.x += dx * pull;
        a.y += dy * pull;
        b.x -= dx * pull;
        b.y -= dy * pull;
      }
    }
    for (const id of ids) {
      const p = pos.get(id)!;
      p.x = Math.max(82, Math.min(width - 82, p.x));
      p.y = Math.max(46, Math.min(height - 54, p.y));
    }
  }

  return { width, height, pos };
}

export function ConsultMindMap({
  open,
  onClose,
  onAsk,
  onNavigateTab,
}: {
  open: boolean;
  onClose: () => void;
  onAsk?: (q: string) => void;
  onNavigateTab?: (tab: string) => void;
}) {
  const [map, setMap] = useState<MindMapData | null>(null);
  const [filter, setFilter] = useState('');
  const [activeType, setActiveType] = useState<string>('all');
  const [focusNeighborhood, setFocusNeighborhood] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const dragRef = useRef<{ active: boolean; x: number; y: number; px: number; py: number }>({
    active: false,
    x: 0,
    y: 0,
    px: 0,
    py: 0,
  });

  const load = useCallback(async (forceRebuild = false) => {
    setBusy(true);
    try {
      const r = await fetch(`/api/consult/mindmap${forceRebuild ? '?refresh=1' : ''}`);
      const out = await r.json();
      setMap(out);
    } catch {
      setMap(null);
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    if (open) {
      load(true);
      setZoom(1);
      setPan({ x: 0, y: 0 });
    }
  }, [open, load]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const allNodes = useMemo(() => (map?.nodes || []).filter((n) => n.type !== 'hub'), [map]);

  const allEdges: EdgeDetail[] = useMemo(() => {
    if (Array.isArray(map?.edgeDetails) && map.edgeDetails.length) return map.edgeDetails;
    return (map?.edges || []).map((e, i) => ({
      id: `e_${i}`,
      src: e[0],
      dst: e[1],
      rel: e[2] || 'vinculo',
      label: (e[2] || '关联').replace(/_/g, ' '),
    }));
  }, [map]);

  const typeCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const n of allNodes) {
      const t = n.type || n.group || 'other';
      counts[t] = (counts[t] || 0) + 1;
    }
    return counts;
  }, [allNodes]);

  const visibleNodes = useMemo(() => {
    const q = filter.trim().toLowerCase();
    let list = allNodes;
    if (activeType !== 'all') {
      list = list.filter((n) => (n.type || n.group) === activeType);
    }
    if (q) {
      list = list.filter(
        (n) =>
          n.label.toLowerCase().includes(q) ||
          (n.blurb || '').toLowerCase().includes(q) ||
          typeInfo(n.type).label.toLowerCase().includes(q)
      );
    }
    if (focusNeighborhood && selectedId) {
      const neigh = new Set<string>([selectedId]);
      for (const e of allEdges) {
        if (e.src === selectedId) neigh.add(e.dst);
        if (e.dst === selectedId) neigh.add(e.src);
      }
      list = allNodes.filter((n) => neigh.has(n.id));
    }
    return list.slice(0, 80);
  }, [allNodes, allEdges, activeType, filter, focusNeighborhood, selectedId]);

  const visibleEdges = useMemo(() => {
    const ids = new Set(visibleNodes.map((n) => n.id));
    return allEdges.filter((e) => ids.has(e.src) && ids.has(e.dst));
  }, [allEdges, visibleNodes]);

  const layout = useMemo(() => computeGraphLayout(visibleNodes, visibleEdges), [visibleNodes, visibleEdges]);

  const selectedNode = useMemo(
    () => allNodes.find((n) => n.id === selectedId) || null,
    [allNodes, selectedId]
  );

  const selectedLinks = useMemo(() => {
    if (!selectedId) return [];
    const byId = new Map(allNodes.map((n) => [n.id, n]));
    return allEdges
      .filter((e) => e.src === selectedId || e.dst === selectedId)
      .map((e) => {
        const otherId = e.src === selectedId ? e.dst : e.src;
        const other = byId.get(otherId);
        return {
          edge: e,
          direction: e.src === selectedId ? 'out' : 'in',
          other,
        };
      })
      .filter((x) => Boolean(x.other));
  }, [selectedId, allEdges, allNodes]);

  const connectedIds = useMemo(() => {
    const set = new Set<string>();
    if (!selectedId) return set;
    set.add(selectedId);
    for (const l of selectedLinks) {
      if (l.other) set.add(l.other.id);
    }
    return set;
  }, [selectedId, selectedLinks]);

  const resetView = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  if (!open) return null;

  return (
    <section
      className={`zf-mindmap-panel ${expanded ? 'expanded' : ''}`}
      role="dialog"
      aria-label="实时运营地图"
    >
      <div className="zf-mindmap-head">
        <div className="zf-mindmap-title-wrap">
          <Compass size={16} />
          <div>
            <strong>{map?.title || '实时运营地图'}</strong>
            <span className="zf-mindmap-sub">
              {busy
                ? '正在同步 CRM 中的真实记录…'
                : `${visibleNodes.length} 个实体 · ${visibleEdges.length} 条真实关联`}
            </span>
          </div>
        </div>

        <div className="zf-mindmap-actions">
          <label className="zf-mindmap-search">
            <Search size={13} />
            <input
              className="zf-mindmap-filter"
              placeholder="搜索实体或来源…"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            />
          </label>
          <div className="zf-mindmap-zoom-group" role="group" aria-label="缩放控制">
            <button
              type="button"
              className="zf-mm-icon-btn"
              title="缩小"
              aria-label="缩小"
              onClick={() => setZoom((z) => Math.max(0.55, Number((z - 0.15).toFixed(2))))}
            >
              <ZoomOut size={14} />
            </button>
            <button type="button" className="zf-mm-zoom-readout mono" onClick={resetView} title="重置视图">
              {Math.round(zoom * 100)}%
            </button>
            <button
              type="button"
              className="zf-mm-icon-btn"
              title="放大"
              aria-label="放大"
              onClick={() => setZoom((z) => Math.min(2.2, Number((z + 0.15).toFixed(2))))}
            >
              <ZoomIn size={14} />
            </button>
          </div>
          <button
            type="button"
            className="zf-mm-icon-btn"
            title="从 CRM 重建"
            aria-label="刷新地图"
            onClick={() => load(true)}
            disabled={busy}
          >
            <RefreshCw size={14} className={busy ? 'spin' : ''} />
          </button>
          <button
            type="button"
            className="zf-mm-icon-btn"
            title={expanded ? '还原大小' : '展开地图'}
            aria-label={expanded ? '还原大小' : '展开地图'}
            onClick={() => setExpanded((v) => !v)}
          >
            {expanded ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
          </button>
          <button type="button" className="zf-mm-icon-btn" title="关闭地图" aria-label="关闭地图" onClick={onClose}>
            <X size={14} />
          </button>
        </div>
      </div>

      <div className="zf-mindmap-types" role="tablist" aria-label="按实体类型筛选">
        <button
          type="button"
          className={`zf-mm-chip ${activeType === 'all' ? 'active' : ''}`}
          onClick={() => {
            setActiveType('all');
            setFocusNeighborhood(false);
          }}
        >
          全部 ({allNodes.length})
        </button>
        {TYPE_ORDER.filter((t) => typeCounts[t] > 0).map((t) => (
          <button
            key={t}
            type="button"
            className={`zf-mm-chip ${activeType === t ? 'active' : ''}`}
            onClick={() => {
              setActiveType(t);
              setFocusNeighborhood(false);
            }}
          >
            <span className="zf-mm-dot" style={{ background: typeInfo(t).colorVar }} />
            {typeInfo(t).label} ({typeCounts[t]})
          </button>
        ))}
        {selectedNode && (
          <button
            type="button"
            className={`zf-mm-chip ${focusNeighborhood ? 'active' : ''}`}
            onClick={() => setFocusNeighborhood((v) => !v)}
          >
            {focusNeighborhood ? '正在显示邻近节点' : '聚焦此节点的连接'}
          </button>
        )}
      </div>

      <div className="zf-mindmap-body">
        <div
          className="zf-mindmap-stage"
          onPointerDown={(e) => {
            if ((e.target as HTMLElement).closest('.zf-mindmap-node')) return;
            dragRef.current = { active: true, x: e.clientX, y: e.clientY, px: pan.x, py: pan.y };
            (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            if (!dragRef.current.active) return;
            setPan({
              x: dragRef.current.px + (e.clientX - dragRef.current.x),
              y: dragRef.current.py + (e.clientY - dragRef.current.y),
            });
          }}
          onPointerUp={() => {
            dragRef.current.active = false;
          }}
          onWheel={(e) => {
            if (!e.ctrlKey && !e.metaKey) return;
            e.preventDefault();
            setZoom((z) => Math.max(0.55, Math.min(2.2, Number((z + (e.deltaY < 0 ? 0.1 : -0.1)).toFixed(2)))));
          }}
        >
          {visibleNodes.length === 0 ? (
            <div className="zf-mindmap-empty">
              当前筛选条件下没有匹配的实体。
            </div>
          ) : (
            <svg
              className="zf-mindmap-svg"
              viewBox={`0 0 ${layout.width} ${layout.height}`}
              width="100%"
              height={expanded ? 540 : 380}
            >
              <g transform={`translate(${pan.x}, ${pan.y}) scale(${zoom})`}>
                {visibleEdges.map((e) => {
                  const a = layout.pos.get(e.src);
                  const b = layout.pos.get(e.dst);
                  if (!a || !b) return null;
                  const highlighted = Boolean(selectedId && (e.src === selectedId || e.dst === selectedId));
                  const dimmed = Boolean(selectedId && !highlighted);
                  const mx = (a.x + b.x) / 2;
                  const my = (a.y + b.y) / 2;
                  return (
                    <g key={e.id} className={highlighted ? 'zf-mm-edge-hi' : dimmed ? 'zf-mm-edge-dim' : ''}>
                      <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} className="zf-mindmap-edge" />
                      {highlighted && (
                        <text x={mx} y={my - 4} textAnchor="middle" className="zf-mindmap-edge-label">
                          {e.label}
                        </text>
                      )}
                    </g>
                  );
                })}

                {visibleNodes.map((n) => {
                  const p = layout.pos.get(n.id);
                  if (!p) return null;
                  const info = typeInfo(n.type || n.group);
                  const isSelected = selectedId === n.id;
                  const isNeighbor = Boolean(selectedId && connectedIds.has(n.id));
                  const dimmed = Boolean(selectedId && !isNeighbor);
                  return (
                    <g
                      key={n.id}
                      transform={`translate(${p.x}, ${p.y})`}
                      className={`zf-mindmap-node ${isSelected ? 'on' : ''} ${dimmed ? 'dim' : ''}`}
                      onClick={() => setSelectedId((cur) => (cur === n.id ? null : n.id))}
                    >
                      <circle
                        r={isSelected ? p.r + 3 : p.r}
                        fill={info.softVar}
                        stroke={info.colorVar}
                        strokeWidth={isSelected ? 2.6 : 1.8}
                      />
                      <circle r={4} fill={info.colorVar} />
                      <text y={p.r + 14} textAnchor="middle" className="zf-mindmap-label">
                        {cleanNodeLabel(n.label).slice(0, 20)}
                        {cleanNodeLabel(n.label).length > 20 ? '…' : ''}
                      </text>
                    </g>
                  );
                })}
              </g>
            </svg>
          )}
          <div className="zf-mindmap-hint">拖动以移动 · 点击节点以高亮真实关联</div>
        </div>

        <aside className="zf-mindmap-inspector" aria-label="所选记录详情">
          {selectedNode ? (
            <>
              <div className="zf-mm-insp-head">
                <span className="zf-mm-badge">{typeInfo(selectedNode.type).label}</span>
                <strong>{cleanNodeLabel(selectedNode.label)}</strong>
                {selectedNode.blurb && <p>{cleanNodeLabel(selectedNode.blurb)}</p>}
              </div>

              <div className="zf-mm-insp-actions">
                {onNavigateTab && selectedNode.routeTab && selectedNode.type !== 'learning' && selectedNode.type !== 'knowledge' && (
                  <button
                    type="button"
                    className="btn btn-acao"
                    onClick={() => {
                      onNavigateTab(selectedNode.routeTab!);
                      onClose();
                    }}
                  >
                    {typeInfo(selectedNode.type).routeLabel} <ArrowUpRight size={13} />
                  </button>
                )}
                {onAsk && (
                  <button
                    type="button"
                    className="btn"
                    onClick={() => {
                      const prompt =
                        selectedNode.type === 'contact'
                          ? `investigue ${selectedNode.label}`
                          : selectedNode.type === 'campaign'
                            ? `analise a origem ${selectedNode.label}`
                            : selectedNode.type === 'agent'
                              ? `analise o agente ${selectedNode.label}`
                              : selectedNode.label;
                      onAsk(prompt);
                      onClose();
                    }}
                  >
                    <Sparkles size={13} /> 在查询中调查
                  </button>
                )}
              </div>

              <div className="zf-mm-insp-links">
                <span className="zf-mm-insp-k">真实关联 ({selectedLinks.length})</span>
                {selectedLinks.length === 0 ? (
                  <p className="zf-mm-insp-empty">数据库中没有登记其他直接关联。</p>
                ) : (
                  <ul>
                    {selectedLinks.slice(0, 14).map((l) => (
                      <li key={l.edge.id}>
                        <button
                          type="button"
                          className="zf-mm-link-btn"
                          onClick={() => l.other && setSelectedId(l.other.id)}
                        >
                          <span className="zf-mm-link-rel">{l.edge.label}</span>
                          <strong>{cleanNodeLabel(l.other?.label)}</strong>
                          {l.edge.evidence && <small>{cleanNodeLabel(l.edge.evidence)}</small>}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </>
          ) : (
            <div className="zf-mm-insp-idle">
              <strong>请在地图中选择一个节点</strong>
              <p>
                点击任意联系人、来源、商品、提案、会议、智能体或学习记录，即可查看其真实关联并在 CRM 中打开对应记录。
              </p>
              {map?.legend && (
                <ul className="zf-mm-legend">
                  {map.legend.map((line, i) => (
                    <li key={i}>{line}</li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </aside>
      </div>
    </section>
  );
}
