import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowDownUp,
  Bot,
  Boxes,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Factory,
  FileText,
  Layers,
  Package,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Send,
  Settings,
  ShoppingCart,
  Sliders,
  Tag,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import { QuandoVendido } from './QuandoVendido';
import type { BootstrapData } from '../types';
import { LiquidWave, SegmentBlocks } from './BentoWidgets';
import { emitZapFlowSync, subscribeZapFlowSync } from '../lib/liveSync';

type CatSubTab = 'itens' | 'estoque' | 'fornecedores' | 'reposicao' | 'movimentacoes';
type DrawerMode =
  | null
  | 'product_form'
  | 'product_detail'
  | 'categories'
  | 'movement'
  | 'supplier_form'
  | 'link_supplier'
  | 'automation'
  | 'daily_report';

const TYPE_LABELS: Record<string, string> = {
  physical: '实体商品',
  service: '服务',
  digital: '数字商品',
  raw_material: '原料 / 原材料',
  composite: '组合商品',
  kit: '套装 / 组合',
};

const UNIT_OPTIONS = [
  { value: 'un', label: 'un（个）' },
  { value: 'kg', label: 'kg（千克）' },
  { value: 'g', label: 'g（克）' },
  { value: 'mg', label: 'mg（毫克）' },
  { value: 't', label: 't（吨）' },
  { value: 'l', label: 'l（升）' },
  { value: 'ml', label: 'ml（毫升）' },
  { value: 'm', label: 'm（米）' },
  { value: 'cm', label: 'cm（厘米）' },
  { value: 'm2', label: 'm²（平方米）' },
  { value: 'sc', label: 'sc（袋）' },
  { value: 'cx', label: 'cx（箱）' },
  { value: 'pct', label: 'pct（包）' },
  { value: 'hr', label: 'hr（小时）' },
  { value: 'srv', label: 'srv（服务）' },
];

const MOV_LABELS: Record<string, { label: string; tone: 'ok' | 'alerta' | 'warn' | 'muted' }> = {
  in: { label: '入库', tone: 'ok' },
  out: { label: '出库', tone: 'warn' },
  reserve: { label: '预留', tone: 'warn' },
  release: { label: '释放', tone: 'muted' },
  consume: { label: '消耗', tone: 'warn' },
  adjust: { label: '调整', tone: 'muted' },
  loss: { label: '损耗', tone: 'alerta' },
  return: { label: '退货', tone: 'ok' },
};

const fmtMoney = (v: number) =>
  Number(v || 0).toLocaleString('zh-CN', { style: 'currency', currency: 'CNY', minimumFractionDigits: 2 });

const fmtDate = (iso?: string | null) => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso).slice(0, 16);
  return d.toLocaleString('zh-CN', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
};

interface Props {
  bootstrapData: BootstrapData;
  reloadBootstrap: () => Promise<void>;
  toast: (msg: string) => void;
  openProposals: () => void;
  openConsult: (prompt: string) => void;
}

export function CatalogModule({ bootstrapData, reloadBootstrap, toast, openProposals, openConsult }: Props) {
  const [sub, setSub] = useState<CatSubTab>('itens');
  const [ov, setOv] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [drawer, setDrawer] = useState<DrawerMode>(null);

  // Filtros
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [catFilter, setCatFilter] = useState('all');
  const [movFilter, setMovFilter] = useState('all');

  // Seleção & edição
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  // Item do catálogo da empresa: nome, categoria e descrição travados aqui.
  const daEmpresa = Boolean(editingProductId && (ov?.products || []).find((p: any) => p.id === editingProductId)?.catalogo_id);
  const [selectedProduct, setSelectedProduct] = useState<any>(null);
  const [showAdvancedForm, setShowAdvancedForm] = useState(false);

  // Form produto progressivo
  const [prodForm, setProdForm] = useState({
    name: '',
    item_type: 'physical',
    category: '',
    newCategoryInline: '',
    price: '',
    cost: '',
    unit: 'un',
    track_stock: true,
    stock: '0',
    min_stock: '5',
    lead_time_days: '2',
    supplier_id: '',
    sku: '',
    barcode: '',
    image_url: '',
    availability: 'available',
    description: '',
    pitch: '',
    variants: [] as { id?: string; name: string; sku: string; price: string; cost: string; stock: string }[],
    components: [] as { component_product_id: string; quantity: string; unit: string; waste_pct: string }[],
  });

  // Form categorias
  const [newCatName, setNewCatName] = useState('');
  const [newCatDesc, setNewCatDesc] = useState('');

  // Form movimentação manual de estoque
  const [movForm, setMovForm] = useState({
    product_id: '',
    movement_type: 'in',
    quantity: '1',
    unit_cost: '',
    notes: '',
  });

  // Form fornecedor
  const [editingSupId, setEditingSupId] = useState<string | null>(null);
  const [supForm, setSupForm] = useState({
    name: '',
    phone: '',
    email: '',
    contact_name: '',
    category: '原料',
    payment_terms: '',
    default_lead_time_days: '2',
    min_order_value: '0',
    authorized_auto_buy: false,
    availability_note: '',
    notes: '',
  });

  // Form vincular fornecedor a produto
  const [linkSupForm, setLinkSupForm] = useState({
    supplier_id: '',
    purchase_price: '',
    min_order_qty: '1',
    lead_time_days: '2',
    commercial_terms: '',
    availability_status: 'available',
    is_preferred: true,
  });

  // Form automação
  const [autoForm, setAutoForm] = useState<any>(null);
  const [busy, setBusy] = useState(false);

  const loadAll = useCallback(async (propagate = false) => {
    try {
      const r = await fetch('/api/catalog/v3/overview');
      const out = await r.json();
      if (out.ok) {
        setOv(out);
        setAutoForm(out.settings);
        if (selectedProduct) {
          const refreshed = (out.products || []).find((p: any) => p.id === selectedProduct.id);
          if (refreshed) setSelectedProduct(refreshed);
        }
      }
      if (propagate) {
        await reloadBootstrap();
        emitZapFlowSync(['catalog', 'finance', 'kanban', 'dashboard']);
      }
    } catch {
      toast('加载商品目录失败。');
    } finally {
      setLoading(false);
    }
  }, [reloadBootstrap, selectedProduct, toast]);

  useEffect(() => {
    loadAll(false);
  }, []);

  useEffect(() => {
    return subscribeZapFlowSync(({ domains }) => {
      if (domains.includes('all') || domains.includes('kanban') || domains.includes('orders') || domains.includes('finance')) {
        loadAll(false);
      }
    });
  }, [loadAll]);

  useEffect(() => {
    if (!drawer) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawer(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawer]);

  const products: any[] = ov?.products || [];
  const categories: any[] = ov?.categories || [];
  const suppliers: any[] = ov?.suppliers || [];
  const restock = ov?.restock || { suggestions: [], bySupplier: [], totalItemsToRestock: 0, totalEstimatedBrl: 0 };
  const purchaseOrders: any[] = ov?.purchaseOrders || [];
  const movements: any[] = ov?.movements || [];
  const settings = ov?.settings || { allowNegativeStock: false, reserveOnPendingOrder: true };
  const dailyReport = ov?.dailyReport || null;
  const automationRuns: any[] = ov?.automationRuns || [];

  const controlledProducts = useMemo(() => products.filter((p) => p.track_stock === 1 && !['composite', 'kit'].includes(p.item_type)), [products]);
  const unlimitedProducts = useMemo(() => products.filter((p) => p.track_stock === 0 || ['service', 'digital'].includes(p.item_type)), [products]);
  const compositeProducts = useMemo(() => products.filter((p) => ['composite', 'kit'].includes(p.item_type)), [products]);
  const lowStockCount = useMemo(() => controlledProducts.filter((p) => p.is_low_stock).length, [controlledProducts]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (typeFilter !== 'all' && p.item_type !== typeFilter) return false;
      if (catFilter !== 'all' && p.category !== catFilter) return false;
      if (!q) return true;
      return (
        String(p.name || '').toLowerCase().includes(q) ||
        String(p.sku || '').toLowerCase().includes(q) ||
        String(p.barcode || '').toLowerCase().includes(q) ||
        String(p.category || '').toLowerCase().includes(q) ||
        String(p.description || '').toLowerCase().includes(q)
      );
    });
  }, [products, search, typeFilter, catFilter]);

  const filteredMovements = useMemo(
    () => movements.filter((m) => movFilter === 'all' || m.movement_type === movFilter),
    [movements, movFilter]
  );

  // Abre cadastro limpo ou preenchido para edição
  const openProductDrawer = (prod?: any) => {
    if (prod) {
      setEditingProductId(prod.id);
      setProdForm({
        name: prod.name || '',
        item_type: prod.item_type || 'physical',
        category: prod.category || categories[0]?.name || '通用',
        newCategoryInline: '',
        price: String(prod.price ?? ''),
        cost: String(prod.cost ?? ''),
        unit: prod.unit || 'un',
        track_stock: Boolean(prod.track_stock),
        stock: String(prod.stock >= 0 ? prod.stock : 0),
        min_stock: String(prod.min_stock ?? 5),
        lead_time_days: String(prod.lead_time_days ?? 2),
        supplier_id: prod.supplier_id || '',
        sku: prod.sku || '',
        barcode: prod.barcode || '',
        image_url: prod.image_url || '',
        availability: prod.availability || 'available',
        description: prod.description || '',
        pitch: prod.pitch || '',
        variants: (prod.variants || []).map((v: any) => ({
          id: v.id,
          name: v.name || '',
          sku: v.sku || '',
          price: String(v.price ?? ''),
          cost: String(v.cost ?? ''),
          stock: String(v.stock ?? 0),
        })),
        components: (prod.components || []).map((c: any) => ({
          component_product_id: c.component_product_id,
          quantity: String(c.quantity ?? 1),
          unit: c.unit || c.component_unit || 'un',
          waste_pct: String(c.waste_pct ?? 0),
        })),
      });
    } else {
      setEditingProductId(null);
      setProdForm({
        name: '',
        item_type: 'physical',
        category: categories[0]?.name || '通用',
        newCategoryInline: '',
        price: '',
        cost: '',
        unit: 'un',
        track_stock: true,
        stock: '0',
        min_stock: '5',
        lead_time_days: '2',
        supplier_id: '',
        sku: '',
        barcode: '',
        image_url: '',
        availability: 'available',
        description: '',
        pitch: '',
        variants: [],
        components: [],
      });
    }
    setShowAdvancedForm(false);
    setDrawer('product_form');
  };

  // Estimativa ao vivo de custo e margem no formulário
  const estimatedFormCost = useMemo(() => {
    if (['composite', 'kit'].includes(prodForm.item_type) && prodForm.components.length > 0) {
      let sum = 0;
      for (const line of prodForm.components) {
        const comp = products.find((p) => p.id === line.component_product_id);
        if (!comp) continue;
        let qty = Number(line.quantity || 0);
        const from = (line.unit || comp.unit || 'un').toLowerCase();
        const to = (comp.unit || 'un').toLowerCase();
        if (from === 'g' && to === 'kg') qty = qty / 1000;
        else if (from === 'kg' && to === 'g') qty = qty * 1000;
        else if (from === 'ml' && to === 'l') qty = qty / 1000;
        else if (from === 'l' && to === 'ml') qty = qty * 1000;
        else if (from === 'cm' && to === 'm') qty = qty / 100;
        else if (from === 'm' && to === 'cm') qty = qty * 100;
        const waste = 1 + Number(line.waste_pct || 0) / 100;
        sum += qty * waste * Number(comp.cost || 0);
      }
      return Math.round(sum * 100) / 100;
    }
    return Number(prodForm.cost || 0);
  }, [prodForm.item_type, prodForm.components, prodForm.cost, products]);

  const estimatedFormPrice = Number(prodForm.price || 0);
  const estimatedMarginPct =
    estimatedFormPrice > 0 ? Math.round(((estimatedFormPrice - estimatedFormCost) / estimatedFormPrice) * 1000) / 10 : null;

  const isServiceOrDigital = prodForm.item_type === 'service' || prodForm.item_type === 'digital';
  const isCompositeOrKit = prodForm.item_type === 'composite' || prodForm.item_type === 'kit';

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prodForm.name.trim()) return;
    setBusy(true);
    try {
      const chosenCategory = prodForm.newCategoryInline.trim() || prodForm.category || '通用';
      const payload = {
        name: prodForm.name.trim(),
        item_type: prodForm.item_type,
        category: chosenCategory,
        price: Number(prodForm.price || 0),
        cost: isCompositeOrKit && prodForm.components.length > 0 ? estimatedFormCost : Number(prodForm.cost || 0),
        unit: prodForm.unit || 'un',
        track_stock: isServiceOrDigital || isCompositeOrKit ? false : prodForm.track_stock,
        stock: isServiceOrDigital || isCompositeOrKit ? -1 : Number(prodForm.stock || 0),
        min_stock: isServiceOrDigital || isCompositeOrKit ? 0 : Number(prodForm.min_stock || 0),
        lead_time_days: Number(prodForm.lead_time_days || 2),
        supplier_id: prodForm.supplier_id || null,
        sku: prodForm.sku.trim(),
        barcode: prodForm.barcode.trim(),
        image_url: prodForm.image_url.trim(),
        availability: prodForm.availability,
        description: prodForm.description.trim(),
        pitch: prodForm.pitch.trim(),
        variants: prodForm.variants
          .filter((v) => v.name.trim())
          .map((v) => ({
            id: v.id,
            name: v.name.trim(),
            sku: v.sku.trim(),
            price: Number(v.price || prodForm.price || 0),
            cost: Number(v.cost || prodForm.cost || 0),
            stock: Number(v.stock || 0),
            active: true,
          })),
        components: isCompositeOrKit
          ? prodForm.components
              .filter((c) => c.component_product_id && Number(c.quantity) > 0)
              .map((c) => ({
                component_product_id: c.component_product_id,
                quantity: Number(c.quantity),
                unit: c.unit,
                waste_pct: Number(c.waste_pct || 0),
              }))
          : [],
      };
      const url = editingProductId ? `/api/catalog/v3/products/${editingProductId}` : '/api/catalog/v3/products';
      const method = editingProductId ? 'PATCH' : 'POST';
      const r = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const out = await r.json();
      if (!r.ok || !out.ok) {
        toast(out.error || '保存商品失败。');
        return;
      }
      setDrawer(null);
      await loadAll(true);
      toast(editingProductId ? '商品已更新。' : '商品已创建。');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveSettings = async (patch: Record<string, any>, msg = '策略已更新。') => {
    const r = await fetch('/api/catalog/v3/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    const out = await r.json();
    if (out.ok) {
      await loadAll(false);
      toast(msg);
    }
  };

  return (
    <div className="miolo trk" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* ================================================================ */}
      {/* CARDS DO TOPO — VISUAL PRESERVADO INTACTO CONFORME SOLICITADO    */}
      {/* ================================================================ */}
      <div className="bento-grid-3">
        {/* Catálogo 1: Itens ativos + Blocos de distribuição */}
        <article className="bento-card">
          <div className="bento-head">
            <div>
              <div className="bento-title">目录中的商品</div>
              <div className="bento-sub">商品与服务</div>
            </div>
            <button className="bento-arrow" type="button" onClick={() => openProductDrawer()} aria-label="新建商品">
              <Plus size={15} />
            </button>
          </div>
          <div className="bento-big">{products.length || bootstrapData.products.length}</div>
          <SegmentBlocks filled={Math.min(5, products.length || bootstrapData.products.length)} total={5} color="var(--azul-eletrico)" />
        </article>

        {/* Catálogo 2: Estoque vivo + Onda Líquida */}
        <article className="bento-card">
          <LiquidWave color={lowStockCount > 0 ? 'var(--alerta)' : 'var(--azul-eletrico)'} />
          <div className="bento-head">
            <div>
              <div className="bento-title">库存监控</div>
              <div className="bento-sub">{lowStockCount} 件商品预警</div>
            </div>
            <span className={`selo ${lowStockCount > 0 ? 'selo-alerta' : 'selo-ok'}`}>
              {lowStockCount > 0 ? '需补货' : '正常'}
            </span>
          </div>
          <div className="bento-big">{controlledProducts.length}</div>
          <div className="bento-meta-row">
            <div><span className="bento-meta-k">不限库存</span><span className="bento-meta-v">{unlimitedProducts.length}</span></div>
            <div><span className="bento-meta-k">库存管控</span><span className="bento-meta-v">{controlledProducts.length}</span></div>
          </div>
        </article>

        {/* Catálogo 3: Propostas WhatsApp (dados reais) */}
        <article className="bento-card bento-dark-accent">
          <div className="bento-head">
            <div>
              <div className="bento-title">已生成提案</div>
              <div className="bento-sub">
                已发送 {bootstrapData.unifiedMetrics?.proposals.sent ?? 0} · 已接受 {bootstrapData.unifiedMetrics?.proposals.accepted ?? 0}
              </div>
            </div>
            <button className="bento-arrow" type="button" onClick={openProposals} aria-label="打开提案">
              <FileText size={14} />
            </button>
          </div>
          <div className="bento-big">{bootstrapData.proposals.length}</div>
          <div className="bento-meta-row">
            <div><span className="bento-meta-k">草稿</span><span className="bento-meta-v mono">{bootstrapData.unifiedMetrics?.proposals.draft ?? 0}</span></div>
            <div><span className="bento-meta-k">进行中</span><span className="bento-meta-v mono">{fmtMoney(bootstrapData.unifiedMetrics?.proposals.openValueBrl ?? 0)}</span></div>
          </div>
        </article>
      </div>

      {/* ================================================================ */}
      {/* SUB-ABAS LIMPAS DO CATÁLOGO 3.0                                  */}
      {/* ================================================================ */}
      <div className="trk-toolbar">
        <div className="segmentado" role="tablist" aria-label="商品目录分区">
          {(
            [
              ['itens', `商品与服务（${products.length}）`],
              ['estoque', `库存${lowStockCount ? `（${lowStockCount}）` : ''}`],
              ['fornecedores', `供应商（${suppliers.length}）`],
              ['reposicao', `采购与补货${restock.totalItemsToRestock ? `（${restock.totalItemsToRestock}）` : ''}`],
              ['movimentacoes', '库存变动'],
            ] as [CatSubTab, string][]
          ).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={sub === id} className={sub === id ? 'active' : ''} onClick={() => setSub(id)}>
              {label}
            </button>
          ))}
        </div>

        <div className="trk-toolbar-right">
          <button type="button" className="btn" onClick={() => setDrawer('categories')}>
            <Tag size={14} /> 分类（{categories.length}）
          </button>
          <button type="button" className="btn" onClick={() => setDrawer('daily_report')}>
            <ClipboardList size={14} /> 每日报告
          </button>
          <button type="button" className="btn btn-acao" onClick={() => openProductDrawer()}>
            <Plus size={15} /> 新建商品
          </button>
        </div>
      </div>

      {loading && !ov && <div className="fin-skeleton fin-skeleton-lg" />}

      {/* ================================================================ */}
      {/* SUB-ABA 1: PRODUTOS & SERVIÇOS (QUALQUER SEGMENTO / CATEGORIAS)  */}
      {/* ================================================================ */}
      {sub === 'itens' && ov && (
        <section className="trk-panel">
          <div className="trk-panel-head trk-jr-toolbar">
            <div className="cli-chips">
              {(
                [
                  ['all', '全部'],
                  ['physical', '实体商品'],
                  ['service', '服务'],
                  ['digital', '数字商品'],
                  ['raw_material', '原料'],
                  ['composite', '组合商品'],
                  ['kit', '套装'],
                ] as [string, string][]
              ).map(([k, lbl]) => (
                <button key={k} type="button" className={`cli-chip ${typeFilter === k ? 'on' : ''}`} onClick={() => setTypeFilter(k)}>
                  {lbl}
                </button>
              ))}
            </div>

            <div className="trk-inline-actions">
              <label className="kb-search">
                <Search size={14} />
                <input
                  type="search"
                  placeholder="搜索名称、SKU 或条码..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </label>
              <select className="trk-assign-select" aria-label="按分类筛选" value={catFilter} onChange={(e) => setCatFilter(e.target.value)}>
                <option value="all">全部分类</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.name}>{c.name} ({c.itemsCount})</option>
                ))}
              </select>
              <button
                type="button"
                className="btn btn-quieto"
                onClick={() => openConsult('目录中哪些商品的利润率最高？哪些商品销量大但盈利低？')}
              >
                <Bot size={13} /> 分析利润率
              </button>
            </div>
          </div>

          {filteredProducts.length === 0 ? (
            <div className="fin-empty-rich">
              <span className="fin-empty-ico"><Package size={20} /></span>
              <h4>此筛选条件下未找到商品</h4>
              <p>使用您自己的业务分类登记实体商品、服务、原料、组合商品或套装。</p>
              <button type="button" className="btn btn-acao" onClick={() => openProductDrawer()}>
                <Plus size={14} /> 添加商品
              </button>
            </div>
          ) : (
            <div className="cat-grade">
              {filteredProducts.map((p) => {
                const cap = p.production_capacity;
                const stockText =
                  p.availability === 'paused'
                    ? '已暂停'
                    : cap
                      ? cap.unlimited
                        ? '按需生产'
                        : `可生产：${cap.producibleUnits}`
                      : !p.track_stock
                        ? TYPE_LABELS[p.item_type] || '服务'
                        : `可用：${p.available_stock} ${p.unit}`;
                const toneClass =
                  p.availability === 'paused'
                    ? 'selo-alerta'
                    : p.is_low_stock || (cap && !cap.unlimited && cap.producibleUnits === 0)
                      ? 'selo-alerta'
                      : !p.track_stock
                        ? 'selo-info'
                        : 'selo-ok';

                return (
                  <article key={p.id} className="cat-card">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        <span className="selo selo-lilas">{p.category}</span>
                        <span className="cat-type-tag">{TYPE_LABELS[p.item_type] || p.item_type}</span>
                      </div>
                      <span className={`selo ${toneClass} mono`}>{stockText}</span>
                    </div>

                    {p.image_url && (
                      <div className="cat-thumb">
                        <img src={p.image_url} alt={p.name} width={320} height={110} />
                      </div>
                    )}

                    <strong style={{ fontSize: 15.5, lineHeight: 1.25 }}>{p.name}</strong>
                    {p.sku && <span className="mono" style={{ fontSize: 11, color: 'var(--tinta-3)' }}>SKU: {p.sku}</span>}
                    <p style={{ fontSize: 13, color: 'var(--tinta-2)', flex: 1, margin: 0 }}>
                      {p.description || '暂无描述。'}
                    </p>

                    <div className="cat-cost-row">
                      <span>成本：<b className="mono">{fmtMoney(p.cost)}</b></span>
                      <span>利润率：<b className="mono">{p.marginPct !== null ? `${p.marginPct}%` : '—'}</b></span>
                      {p.components?.length > 0 && <span>{p.components.length} 种原料</span>}
                      {p.variants?.length > 0 && <span>{p.variants.length} 个规格</span>}
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, paddingTop: 10, borderTop: '1px solid var(--linha)' }}>
                      <span className="mono" style={{ fontSize: 17, fontWeight: 800, color: 'var(--tinta-1)' }}>
                        {fmtMoney(p.price)}<small style={{ fontSize: 11, fontWeight: 500, color: 'var(--tinta-3)' }}>/{p.unit}</small>
                      </span>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button
                          className="btn"
                          type="button"
                          style={{ minHeight: 32, padding: '4px 10px', fontSize: 12 }}
                          onClick={() => {
                            setSelectedProduct(p);
                            setDrawer('product_detail');
                          }}
                        >
                          详情
                        </button>
                        <button
                          className="btn btn-quieto"
                          type="button"
                          style={{ minHeight: 32, padding: '4px 8px' }}
                          aria-label={`编辑 ${p.name}`}
                          onClick={() => openProductDrawer(p)}
                        >
                          <Pencil size={13} />
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* ================================================================ */}
      {/* SUB-ABA 2: ESTOQUE AUTOMATIZADO + CAPACIDADE DE PRODUÇÃO         */}
      {/* ================================================================ */}
      {sub === 'estoque' && ov && (
        <div className="fin-main-grid">
          <section className="trk-panel">
            <div className="trk-panel-head trk-jr-toolbar">
              <div>
                <h3>库存状况</h3>
                <p>总余额、待处理订单中的预留，以及可用于销售或生产的净可用量。</p>
              </div>
              <div className="trk-inline-actions">
                <label className="trk-check-row" style={{ fontSize: 12 }}>
                  <input
                    type="checkbox"
                    checked={Boolean(settings.reserveOnPendingOrder)}
                    onChange={(e) => handleSaveSettings({ reserveOnPendingOrder: e.target.checked }, '预留策略已更新。')}
                  />
                  在待处理订单中预留
                </label>
                <label className="trk-check-row" style={{ fontSize: 12 }}>
                  <input
                    type="checkbox"
                    checked={Boolean(settings.allowNegativeStock)}
                    onChange={(e) => handleSaveSettings({ allowNegativeStock: e.target.checked }, '负库存策略已更新。')}
                  />
                  允许负库存
                </label>
                <button
                  type="button"
                  className="btn btn-acao"
                  onClick={() => {
                    setMovForm({ product_id: controlledProducts[0]?.id || '', movement_type: 'in', quantity: '1', unit_cost: '', notes: '' });
                    setDrawer('movement');
                  }}
                >
                  <ArrowDownUp size={14} /> 调整库存
                </button>
              </div>
            </div>

            {controlledProducts.length === 0 ? (
              <div className="fin-empty-rich">
                <h4>暂无库存管控商品</h4>
                <p>登记实体商品或原材料，以管理入库、预留、出库和最低库存预警。</p>
              </div>
            ) : (
              <div className="trk-table-wrap">
                <table className="trk-tbl">
                  <thead>
                    <tr>
                      <th>商品</th>
                      <th>类型</th>
                      <th className="r">总量</th>
                      <th className="r">已预留</th>
                      <th className="r">可用</th>
                      <th className="r">最低</th>
                      <th>状态</th>
                      <th className="r">操作</th>
                    </tr>
                  </thead>
                  <tbody>
                    {controlledProducts.map((p) => (
                      <tr key={p.id} className="trk-tbl-row">
                        <td>
                          <strong>{p.name}</strong>
                          <div className="trk-tbl-sub">{p.category}{p.sku ? ` · ${p.sku}` : ''}</div>
                        </td>
                        <td className="trk-tbl-sub">{TYPE_LABELS[p.item_type] || p.item_type}</td>
                        <td className="r mono">{p.stock} {p.unit}</td>
                        <td className="r mono">{p.reserved_stock} {p.unit}</td>
                        <td className="r mono"><strong>{p.available_stock} {p.unit}</strong></td>
                        <td className="r mono">{p.min_stock} {p.unit}</td>
                        <td>
                          <span className={`fin-status-dot tone-${(p.available_stock ?? 0) <= 0 ? 'alerta' : p.is_low_stock ? 'warn' : 'ok'}`}>
                            {(p.available_stock ?? 0) <= 0 ? '缺货' : p.is_low_stock ? '低于最低库存' : '正常'}
                          </span>
                        </td>
                        <td className="r">
                          <button
                            type="button"
                            className="btn"
                            style={{ minHeight: 28, padding: '2px 10px', fontSize: 12 }}
                            onClick={() => {
                              setMovForm({ product_id: p.id, movement_type: 'in', quantity: '1', unit_cost: String(p.cost || ''), notes: '' });
                              setDrawer('movement');
                            }}
                          >
                            调整
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="trk-panel">
            <div className="trk-panel-head">
              <div>
                <h3><Factory size={14} /> 可生产量（组合商品与套装）</h3>
                <p>根据可用原料实时计算</p>
              </div>
            </div>
            {compositeProducts.length === 0 ? (
              <p className="cli-d-muted">尚未登记任何带配方的组合商品或套装。</p>
            ) : (
              <div className="trk-flat-list">
                {compositeProducts.map((p) => {
                  const cap = p.production_capacity;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      className="fin-ops-row"
                      onClick={() => {
                        setSelectedProduct(p);
                        setDrawer('product_detail');
                      }}
                    >
                      <div>
                        <strong>{p.name}</strong>
                        <span>
                          {cap?.bottleneck
                            ? `瓶颈：${cap.bottleneck.name}（${cap.bottleneck.available} ${cap.bottleneck.unit}）`
                            : `${p.components?.length || 0} 个组件 · 成本 ${fmtMoney(p.cost)}`}
                        </span>
                      </div>
                      <b className="mono">{cap ? (cap.unlimited ? '不限' : `${cap.producibleUnits} 件`) : '无配方'}</b>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* ================================================================ */}
      {/* SUB-ABA 3: FORNECEDORES UNIFICADOS (ZERO DUPLICAÇÃO FINANCEIRO)  */}
      {/* ================================================================ */}
      {sub === 'fornecedores' && ov && (
        <section className="trk-panel">
          <div className="trk-panel-head trk-jr-toolbar">
            <div>
              <h3>已与财务集成的供应商</h3>
              <p>与财务共用的统一数据——可为同一商品或原料关联多个供应商。</p>
            </div>
            <div className="trk-inline-actions">
              <button
                type="button"
                className="btn btn-quieto"
                onClick={() => openConsult('目录中记录的哪些供应商商务条件最优？')}
              >
                <Bot size={13} /> 比较条件
              </button>
              <button
                type="button"
                className="btn btn-acao"
                onClick={() => {
                  setEditingSupId(null);
                  setSupForm({
                    name: '',
                    phone: '',
                    email: '',
                    contact_name: '',
                    category: '原料',
                    payment_terms: '',
                    default_lead_time_days: '2',
                    min_order_value: '0',
                    authorized_auto_buy: false,
                    availability_note: '',
                    notes: '',
                  });
                  setDrawer('supplier_form');
                }}
              >
                <Plus size={14} /> 新建供应商
              </button>
            </div>
          </div>

          {suppliers.length === 0 ? (
            <div className="fin-empty-rich">
              <span className="fin-empty-ico"><Truck size={20} /></span>
              <h4>暂无供应商</h4>
              <p>登记供应商的采购价、交期和条件，即可启用智能补货。</p>
            </div>
          ) : (
            <div className="trk-table-wrap">
              <table className="trk-tbl">
                <thead>
                  <tr>
                    <th>供应商</th>
                    <th>联系方式</th>
                    <th>条件与交期</th>
                    <th className="r">商品</th>
                    <th className="r">采购额</th>
                    <th>自动采购</th>
                    <th className="r">操作</th>
                  </tr>
                </thead>
                <tbody>
                  {suppliers.map((s) => (
                    <tr key={s.id} className="trk-tbl-row">
                      <td>
                        <strong>{s.name}</strong>
                        <div className="trk-tbl-sub">{s.category}{s.availability_note ? ` · ${s.availability_note}` : ''}</div>
                      </td>
                      <td className="mono" style={{ fontSize: 12.5 }}>
                        {s.phone}
                        {s.email && <div className="trk-tbl-sub">{s.email}</div>}
                      </td>
                      <td className="trk-tbl-sub">
                        交期 {s.default_lead_time_days} 天 · 起订 {fmtMoney(s.min_order_value || 0)}
                        {s.payment_terms && <div>{s.payment_terms}</div>}
                      </td>
                      <td className="r mono">{s.productsCount}</td>
                      <td className="r mono">{fmtMoney(s.totalPurchasedBrl || 0)}</td>
                      <td>
                        <span className={`fin-status-dot tone-${s.authorized_auto_buy ? 'ok' : 'muted'}`}>
                          {s.authorized_auto_buy ? '已授权' : '手动'}
                        </span>
                      </td>
                      <td className="r">
                        <button
                          type="button"
                          className="btn btn-quieto"
                          onClick={() => {
                            setEditingSupId(s.id);
                            setSupForm({
                              name: s.name || '',
                              phone: s.phone || '',
                              email: s.email || '',
                              contact_name: s.contact_name || '',
                              category: s.category || '原料',
                              payment_terms: s.payment_terms || '',
                              default_lead_time_days: String(s.default_lead_time_days ?? 2),
                              min_order_value: String(s.min_order_value ?? 0),
                              authorized_auto_buy: Boolean(s.authorized_auto_buy),
                              availability_note: s.availability_note || '',
                              notes: s.notes || '',
                            });
                            setDrawer('supplier_form');
                          }}
                        >
                          <Pencil size={13} /> 编辑
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* ================================================================ */}
      {/* SUB-ABA 4: COMPRAS & REPOSIÇÃO INTELIGENTE + ROTINAS             */}
      {/* ================================================================ */}
      {sub === 'reposicao' && ov && (
        <div className="fin-main-grid">
          <section className="trk-panel">
            <div className="trk-panel-head trk-jr-toolbar">
              <div>
                <h3>智能补货建议</h3>
                <p>
                  综合考虑可用余额、最低库存、待处理预留、近 14 天消耗、交货周期和进行中的采购。
                </p>
              </div>
              <div className="trk-inline-actions">
                <button type="button" className="btn" onClick={() => setDrawer('automation')}>
                  <Settings size={14} /> 例行任务与限制
                </button>
                <button
                  type="button"
                  className="btn btn-quieto"
                  onClick={() => openConsult('明天需要采购什么？哪些原料会最先用完？')}
                >
                  <Bot size={13} /> 向咨询助手提问
                </button>
              </div>
            </div>

            {restock.bySupplier.length === 0 ? (
              <div className="fin-empty-rich">
                <span className="fin-empty-ico"><CheckCircle2 size={20} /></span>
                <h4>库存充足</h4>
                <p>根据最低库存和近期消耗，目前没有需要补货的商品或原料。</p>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                {restock.bySupplier.map((grp: any) => (
                  <div key={grp.supplierId || 'none'} className="cat-restock-group">
                    <div className="cat-restock-head">
                      <div>
                        <strong>{grp.supplierName}</strong>
                        <span className="trk-tbl-sub">
                          {grp.items.length} 件商品 · 预估 {fmtMoney(grp.estimatedTotalBrl)}
                        </span>
                      </div>
                      {grp.supplierId ? (
                        <button
                          type="button"
                          className="btn btn-acao"
                          disabled={busy}
                          onClick={async () => {
                            setBusy(true);
                            try {
                              const r = await fetch('/api/catalog/v3/purchase-orders', {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({
                                  supplier_id: grp.supplierId,
                                  items: grp.items.map((it: any) => ({
                                    product_id: it.productId,
                                    quantity: it.suggestedQty,
                                    unit: it.unit,
                                    unit_cost: it.unitCost,
                                  })),
                                  notes: '由智能补货汇总生成的订单',
                                }),
                              });
                              const out = await r.json();
                              if (out.ok) {
                                await loadAll(true);
                                toast(`已为 ${grp.supplierName} 创建采购订单。`);
                              } else {
                                toast(out.error || '生成采购订单失败。');
                              }
                            } finally {
                              setBusy(false);
                            }
                          }}
                        >
                          <ShoppingCart size={13} /> 生成采购订单
                        </button>
                      ) : (
                        <span className="trk-tbl-sub">为商品关联供应商后即可生成采购单</span>
                      )}
                    </div>

                    <div className="trk-table-wrap">
                      <table className="trk-tbl">
                        <thead>
                          <tr>
                            <th>商品</th>
                            <th className="r">可用 / 最低</th>
                            <th className="r">可支撑天数</th>
                            <th className="r">建议数量</th>
                            <th className="r">预估金额</th>
                          </tr>
                        </thead>
                        <tbody>
                          {grp.items.map((it: any) => (
                            <tr key={it.productId} className="trk-tbl-row">
                              <td>
                                <strong>{it.productName}</strong>
                                <div className="trk-tbl-sub">{it.reason}</div>
                              </td>
                              <td className="r mono">{it.available} / {it.minStock} {it.unit}</td>
                              <td className="r mono">{it.daysOfCover !== null ? `${it.daysOfCover} 天` : '无历史数据'}</td>
                              <td className="r mono"><strong>{it.suggestedQty} {it.unit}</strong></td>
                              <td className="r mono">{fmtMoney(it.estimatedTotalBrl)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="trk-panel">
            <div className="trk-panel-head">
              <div>
                <h3>采购订单（{purchaseOrders.length}）</h3>
                <p>发送给供应商并办理入库及财务入账，且不会重复计入支出。</p>
              </div>
            </div>
            {purchaseOrders.length === 0 ? (
              <p className="cli-d-muted">尚未生成采购订单。</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {purchaseOrders.map((po) => (
                  <div key={po.id} className="cat-po-card">
                    <div className="cat-po-top">
                      <div>
                        <strong>{po.supplier_name}</strong>
                        <span className="trk-tbl-sub">
                          #{po.id.slice(-6)} · {po.items.length} 件商品 · {fmtDate(po.created_at)}
                        </span>
                      </div>
                      <span
                        className={`fin-status-dot tone-${
                          po.status === 'received' ? 'ok' : po.status === 'canceled' ? 'alerta' : 'warn'
                        }`}
                      >
                        {po.status === 'draft' ? '草稿' : po.status === 'sent' ? '已发送' : po.status === 'received' ? '已收货' : '已取消'}
                      </span>
                    </div>
                    <div className="trk-tbl-sub">
                      {po.items.map((i: any) => `${i.quantity} ${i.unit} ${i.product_name}`).join(' · ')}
                    </div>
                    <div className="cat-po-foot">
                      <strong className="mono">{fmtMoney(po.total_amount)}</strong>
                      <div style={{ display: 'flex', gap: 6 }}>
                        {['draft', 'approved'].includes(po.status) && (
                          <button
                            type="button"
                            className="btn"
                            style={{ minHeight: 28, padding: '2px 8px', fontSize: 12 }}
                            onClick={async () => {
                              const r = await fetch(`/api/catalog/v3/purchase-orders/${po.id}/send`, { method: 'POST' });
                              const out = await r.json();
                              await loadAll(false);
                              toast(out.sentViaWhatsApp ? '已通过 WhatsApp 向供应商发送订单！' : '订单已标记为已发送（WhatsApp 未连接）。');
                            }}
                          >
                            <Send size={12} /> 发送
                          </button>
                        )}
                        {['draft', 'approved', 'sent'].includes(po.status) && (
                          <button
                            type="button"
                            className="btn btn-acao"
                            style={{ minHeight: 28, padding: '2px 8px', fontSize: 12 }}
                            onClick={async () => {
                              const r = await fetch(`/api/catalog/v3/purchase-orders/${po.id}/receive`, {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({ markPaid: false }),
                              });
                              const out = await r.json();
                              if (out.ok) {
                                await loadAll(true);
                                toast('已收货：库存已更新，并已在财务中登记应付。');
                              } else {
                                toast(out.error || '收货失败。');
                              }
                            }}
                          >
                            <CheckCircle2 size={12} /> 确认收货
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* ================================================================ */}
      {/* SUB-ABA 5: MOVIMENTAÇÕES DE ESTOQUE                              */}
      {/* ================================================================ */}
      {sub === 'movimentacoes' && ov && (
        <section className="trk-panel">
          <div className="trk-panel-head trk-jr-toolbar">
            <div className="cli-chips">
              {(
                [
                  ['all', '全部'],
                  ['in', '入库'],
                  ['out', '出库'],
                  ['reserve', '预留'],
                  ['consume', '原料消耗'],
                  ['loss', '损耗'],
                  ['return', '退货'],
                ] as [string, string][]
              ).map(([k, lbl]) => (
                <button key={k} type="button" className={`cli-chip ${movFilter === k ? 'on' : ''}`} onClick={() => setMovFilter(k)}>
                  {lbl}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="btn btn-acao"
              onClick={() => {
                setMovForm({ product_id: controlledProducts[0]?.id || '', movement_type: 'in', quantity: '1', unit_cost: '', notes: '' });
                setDrawer('movement');
              }}
            >
              <Plus size={14} /> 新建库存变动
            </button>
          </div>

          {filteredMovements.length === 0 ? (
            <p className="cli-d-muted">此筛选条件下暂无库存变动记录。</p>
          ) : (
            <div className="trk-table-wrap">
              <table className="trk-tbl">
                <thead>
                  <tr>
                    <th>日期</th>
                    <th>商品</th>
                    <th>类型</th>
                    <th className="r">数量</th>
                    <th className="r">变动前 → 变动后</th>
                    <th>备注</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredMovements.map((m) => {
                    const meta = MOV_LABELS[m.movement_type] || { label: m.movement_type, tone: 'muted' as const };
                    return (
                      <tr key={m.id} className="trk-tbl-row">
                        <td className="mono" style={{ whiteSpace: 'nowrap' }}>{fmtDate(m.created_at)}</td>
                        <td><strong>{m.product_name}</strong></td>
                        <td><span className={`fin-status-dot tone-${meta.tone}`}>{meta.label}</span></td>
                        <td className="r mono">{m.quantity} {m.unit}</td>
                        <td className="r mono">{m.stock_before} → <strong>{m.stock_after}</strong></td>
                        <td className="trk-tbl-sub">{m.notes || m.reference_type}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* ================================================================ */}
      {/* DRAWERS CONTEXTUAIS                                              */}
      {/* ================================================================ */}

      {/* Drawer 1: Cadastro / Edição Progressiva de Produto ou Serviço */}
      {drawer === 'product_form' && (
        <aside className="proposal-drawer-backdrop" role="dialog" aria-modal="true" aria-label="商品登记" onClick={() => setDrawer(null)}>
          <section className="proposal-drawer" onClick={(e) => e.stopPropagation()}>
            <div className="proposal-drawer-head">
              <div>
                <span className="proposal-kicker">通用商品目录</span>
                <h3>{editingProductId ? '编辑商品' : '新建商品或服务'}</h3>
              </div>
              <button type="button" className="btn btn-quieto" aria-label="关闭" onClick={() => setDrawer(null)}>
                <X size={16} />
              </button>
            </div>

            <form className="proposal-fields" onSubmit={handleSaveProduct}>
              {(() => {
                // Item do catálogo da empresa: nome, categoria e descrição vêm da Central.
                const v = editingProductId ? (ov?.products || []).find((p: any) => p.id === editingProductId) : null;
                if (!v?.catalogo_id) return null;
                return (
                  <div className="cat-da-empresa" role="note">
                    <strong>企业目录商品</strong>
                    <span>
                      名称、分类和描述需在中心修改。{Number(v.preco_proprio) === 1 ? '本门店使用自定义价格。' : '当前使用企业价格；若企业开放，可设置本门店价格。'}
                    </span>
                    {Number(v.preco_proprio) === 1 && (
                      <button
                        type="button"
                        className="btn btn-quieto"
                        onClick={async () => {
                          const r = await fetch(`/api/catalog/v3/products/${v.id}/preco-da-empresa`, { method: 'POST' });
                          const out = await r.json().catch(() => ({}));
                          if (!r.ok) return toast(out.error || '无法恢复为企业价格。');
                          setProdForm((f) => ({ ...f, price: String(out.preco) }));
                          toast('已恢复为企业价格。');
                          await loadAll(true);
                        }}
                      >
                        恢复企业价格
                      </button>
                    )}
                  </div>
                );
              })()}
              <div className="sys-form-grid">
                <label>
                  商品类型
                  <select
                    value={prodForm.item_type}
                    onChange={(e) => {
                      const t = e.target.value;
                      setProdForm((f) => ({
                        ...f,
                        item_type: t,
                        track_stock: ['physical', 'raw_material'].includes(t),
                        unit: t === 'service' ? 'srv' : f.unit === 'srv' ? 'un' : f.unit,
                      }));
                    }}
                  >
                    <option value="physical">实体商品</option>
                    <option value="service">服务（无库存）</option>
                    <option value="digital">数字商品（无库存）</option>
                    <option value="raw_material">原材料 / 原料</option>
                    <option value="composite">组合商品（含配方/明细）</option>
                    <option value="kit">套装 / 组合</option>
                  </select>
                </label>

                <label>
                  计量单位
                  <select value={prodForm.unit} onChange={(e) => setProdForm({ ...prodForm, unit: e.target.value })}>
                    {UNIT_OPTIONS.map((u) => (
                      <option key={u.value} value={u.value}>{u.label}</option>
                    ))}
                  </select>
                </label>
              </div>

              <label>
                商品名称
                <input required disabled={daEmpresa} value={prodForm.name} onChange={(e) => setProdForm({ ...prodForm, name: e.target.value })} placeholder="例如：20kg 装肥料、咨询服务、手工汉堡..." />
              </label>

              <div className="sys-form-grid">
                <label>
                  分类
                  <select disabled={daEmpresa} value={prodForm.category} onChange={(e) => setProdForm({ ...prodForm, category: e.target.value })}>
                    {categories.map((c) => (
                      <option key={c.id} value={c.name}>{c.name}</option>
                    ))}
                    <option value="通用">通用</option>
                  </select>
                </label>
                <label>
                  或立即新建分类
                  <input
                    disabled={daEmpresa}
                    value={prodForm.newCategoryInline}
                    onChange={(e) => setProdForm({ ...prodForm, newCategoryInline: e.target.value })}
                    placeholder="例如：肥料、套餐、方案..."
                  />
                </label>
              </div>

              <div className="sys-form-grid">
                <label>
                  销售价格（¥）
                  <input required type="number" min="0" step="0.01" className="mono" value={prodForm.price} onChange={(e) => setProdForm({ ...prodForm, price: e.target.value })} />
                </label>
                <label>
                  单位成本（¥）{isCompositeOrKit && prodForm.components.length > 0 ? '（自动计算）' : ''}
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    className="mono"
                    disabled={isCompositeOrKit && prodForm.components.length > 0}
                    value={isCompositeOrKit && prodForm.components.length > 0 ? String(estimatedFormCost) : prodForm.cost}
                    onChange={(e) => setProdForm({ ...prodForm, cost: e.target.value })}
                  />
                </label>
              </div>

              <div className="cat-margin-preview">
                <span>预估利润率：</span>
                <strong className="mono">
                  {estimatedMarginPct !== null
                    ? `${estimatedMarginPct}% (${fmtMoney(estimatedFormPrice - estimatedFormCost)})`
                    : '请输入销售价格'}
                </strong>
              </div>

              {/* Campos de estoque SOMENTE para físicos e insumos (nunca obriga serviços!) */}
              {!isServiceOrDigital && !isCompositeOrKit && (
                <>
                  <div className="sys-form-grid">
                    <label>
                      当前库存（{prodForm.unit}）
                      <input type="number" step="0.01" className="mono" value={prodForm.stock} onChange={(e) => setProdForm({ ...prodForm, stock: e.target.value })} />
                    </label>
                    <label>
                      预警最低库存
                      <input type="number" min="0" step="0.01" className="mono" value={prodForm.min_stock} onChange={(e) => setProdForm({ ...prodForm, min_stock: e.target.value })} />
                    </label>
                  </div>
                  <div className="sys-form-grid">
                    <label>
                      主要供应商
                      <select value={prodForm.supplier_id} onChange={(e) => setProdForm({ ...prodForm, supplier_id: e.target.value })}>
                        <option value="">可选</option>
                        {suppliers.map((s) => (
                          <option key={s.id} value={s.id}>{s.name}</option>
                        ))}
                      </select>
                    </label>
                    <label>
                      补货周期（天）
                      <input type="number" min="0" className="mono" value={prodForm.lead_time_days} onChange={(e) => setProdForm({ ...prodForm, lead_time_days: e.target.value })} />
                    </label>
                  </div>
                </>
              )}

              {/* Editor de Composição / Ficha Técnica para Compostos e Kits */}
              {isCompositeOrKit && (
                <div className="cat-comp-box">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <h4 className="fin-subhead" style={{ margin: 0 }}><Layers size={12} /> 配方 / 原料明细</h4>
                    <button
                      type="button"
                      className="btn btn-quieto"
                      onClick={() =>
                        setProdForm((f) => ({
                          ...f,
                          components: [
                            ...f.components,
                            { component_product_id: products.find((p) => p.id !== editingProductId)?.id || '', quantity: '1', unit: 'un', waste_pct: '0' },
                          ],
                        }))
                      }
                    >
                      <Plus size={12} /> 原料
                    </button>
                  </div>
                  {prodForm.components.length === 0 ? (
                    <p className="cli-d-muted" style={{ margin: 0 }}>
                      添加组成该商品的原料或项目（支持 kg↔g、l↔ml、m↔cm 换算）。
                    </p>
                  ) : (
                    prodForm.components.map((line, idx) => (
                      <div key={idx} className="cat-comp-row">
                        <select
                          value={line.component_product_id}
                          onChange={(e) => {
                            const cid = e.target.value;
                            const comp = products.find((p) => p.id === cid);
                            setProdForm((f) => ({
                              ...f,
                              components: f.components.map((c, i) => (i === idx ? { ...c, component_product_id: cid, unit: comp?.unit || c.unit } : c)),
                            }));
                          }}
                        >
                          <option value="">原料...</option>
                          {products
                            .filter((p) => p.id !== editingProductId)
                            .map((p) => (
                              <option key={p.id} value={p.id}>{p.name} ({p.unit})</option>
                            ))}
                        </select>
                        <input
                          type="number"
                          step="0.001"
                          min="0.001"
                          className="mono"
                          placeholder="数量"
                          value={line.quantity}
                          onChange={(e) =>
                            setProdForm((f) => ({
                              ...f,
                              components: f.components.map((c, i) => (i === idx ? { ...c, quantity: e.target.value } : c)),
                            }))
                          }
                        />
                        <select
                          value={line.unit}
                          onChange={(e) =>
                            setProdForm((f) => ({
                              ...f,
                              components: f.components.map((c, i) => (i === idx ? { ...c, unit: e.target.value } : c)),
                            }))
                          }
                        >
                          {UNIT_OPTIONS.map((u) => <option key={u.value} value={u.value}>{u.value}</option>)}
                        </select>
                        <button
                          type="button"
                          className="lead-btn"
                          aria-label="移除组件"
                          onClick={() => setProdForm((f) => ({ ...f, components: f.components.filter((_, i) => i !== idx) }))}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    ))
                  )}
                </div>
              )}

              {editingProductId && <QuandoVendido productId={editingProductId} />}

              <label>
                商业描述（供 WhatsApp 智能体使用）
                <textarea rows={2} disabled={daEmpresa} value={prodForm.description} onChange={(e) => setProdForm({ ...prodForm, description: e.target.value })} placeholder="该商品适合哪类客户..." />
              </label>

              <button type="button" className="btn btn-quieto" onClick={() => setShowAdvancedForm((v) => !v)}>
                {showAdvancedForm ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                {showAdvancedForm ? '隐藏高级选项' : '高级选项（SKU、条码、图片、规格）'}
              </button>

              {showAdvancedForm && (
                <>
                  <div className="sys-form-grid">
                    <label>
                      SKU
                      <input className="mono" value={prodForm.sku} onChange={(e) => setProdForm({ ...prodForm, sku: e.target.value })} placeholder="Ex.: EST-20KG" />
                    </label>
                    <label>
                      条码（EAN）
                      <input className="mono" value={prodForm.barcode} onChange={(e) => setProdForm({ ...prodForm, barcode: e.target.value })} placeholder="789..." />
                    </label>
                  </div>
                  <div className="sys-form-grid">
                    <label>
                      图片 URL（可选）
                      <input value={prodForm.image_url} onChange={(e) => setProdForm({ ...prodForm, image_url: e.target.value })} placeholder="https://..." />
                    </label>
                    <label>
                      可售状态
                      <select value={prodForm.availability} onChange={(e) => setProdForm({ ...prodForm, availability: e.target.value })}>
                        <option value="available">有货</option>
                        <option value="on_demand">按需订购</option>
                        <option value="out_of_stock">售罄</option>
                        <option value="paused">已暂停</option>
                      </select>
                    </label>
                  </div>
                  <div className="cat-comp-box">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <h4 className="fin-subhead" style={{ margin: 0 }}>规格（尺寸、口味、套餐、容量...）</h4>
                      <button
                        type="button"
                        className="btn btn-quieto"
                        onClick={() =>
                          setProdForm((f) => ({
                            ...f,
                            variants: [...f.variants, { name: '', sku: '', price: f.price, cost: f.cost, stock: '0' }],
                          }))
                        }
                      >
                        <Plus size={12} /> 规格
                      </button>
                    </div>
                    {prodForm.variants.map((v, idx) => (
                      <div key={idx} className="cat-comp-row">
                        <input
                          placeholder="名称（例如：50kg / G）"
                          value={v.name}
                          onChange={(e) => setProdForm((f) => ({ ...f, variants: f.variants.map((x, i) => (i === idx ? { ...x, name: e.target.value } : x)) }))}
                        />
                        <input
                          type="number"
                          step="0.01"
                          className="mono"
                          placeholder="价格"
                          value={v.price}
                          onChange={(e) => setProdForm((f) => ({ ...f, variants: f.variants.map((x, i) => (i === idx ? { ...x, price: e.target.value } : x)) }))}
                        />
                        <input
                          placeholder="SKU"
                          className="mono"
                          value={v.sku}
                          onChange={(e) => setProdForm((f) => ({ ...f, variants: f.variants.map((x, i) => (i === idx ? { ...x, sku: e.target.value } : x)) }))}
                        />
                        <button
                          type="button"
                          className="lead-btn"
                          onClick={() => setProdForm((f) => ({ ...f, variants: f.variants.filter((_, i) => i !== idx) }))}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    ))}
                  </div>
                </>
              )}

              <div className="proposal-drawer-actions">
                <button type="button" className="btn" onClick={() => setDrawer(null)}>取消</button>
                <button type="submit" className="btn btn-acao" disabled={busy}>
                  {busy ? '保存中...' : editingProductId ? '保存修改' : '创建商品'}
                </button>
              </div>
            </form>
          </section>
        </aside>
      )}

      {/* Drawer 2: Detalhes do Produto (Composição, Capacidade, Múltiplos Fornecedores) */}
      {drawer === 'product_detail' && selectedProduct && (
        <aside className="proposal-drawer-backdrop" role="dialog" aria-modal="true" aria-label="商品详情" onClick={() => setDrawer(null)}>
          <section className="proposal-drawer" onClick={(e) => e.stopPropagation()}>
            <div className="proposal-drawer-head">
              <div>
                <span className="proposal-kicker">{TYPE_LABELS[selectedProduct.item_type]} · {selectedProduct.category}</span>
                <h3>{selectedProduct.name}</h3>
              </div>
              <button type="button" className="btn btn-quieto" aria-label="关闭" onClick={() => setDrawer(null)}>
                <X size={16} />
              </button>
            </div>

            <div className="proposal-fields">
              <ul className="trk-cov-list">
                <li><span>销售价格</span><strong className="mono">{fmtMoney(selectedProduct.price)} / {selectedProduct.unit}</strong></li>
                <li><span>单位成本</span><strong className="mono">{fmtMoney(selectedProduct.cost)}</strong></li>
                <li><span>预估利润率</span><strong className="mono">{selectedProduct.marginPct !== null ? `${selectedProduct.marginPct}% (${fmtMoney(selectedProduct.marginBrl)})` : '—'}</strong></li>
                {selectedProduct.track_stock === 1 && (
                  <>
                    <li><span>库存余额</span><strong className="mono">{selectedProduct.stock} {selectedProduct.unit}（已预留 {selectedProduct.reserved_stock}）</strong></li>
                    <li><span>净可用库存</span><strong className="mono">{selectedProduct.available_stock} {selectedProduct.unit} · 最低 {selectedProduct.min_stock}</strong></li>
                  </>
                )}
                {selectedProduct.production_capacity && (
                  <li>
                    <span>当前可生产量</span>
                    <strong className="mono">
                      {selectedProduct.production_capacity.unlimited
                        ? '不限'
                        : `${selectedProduct.production_capacity.producibleUnits} 件`}
                    </strong>
                  </li>
                )}
              </ul>

              {selectedProduct.components?.length > 0 && (
                <>
                  <h4 className="fin-subhead">配方 / 原料明细</h4>
                  <ul className="trk-cov-list">
                    {selectedProduct.components.map((c: any) => (
                      <li key={c.id}>
                        <span>{c.component_name} ({c.quantity} {c.unit})</span>
                        <strong className="mono">{fmtMoney(c.line_cost)} · 可用 {c.component_available} {c.component_unit}</strong>
                      </li>
                    ))}
                  </ul>
                </>
              )}

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h4 className="fin-subhead" style={{ margin: 0 }}>已关联供应商（{selectedProduct.suppliers?.length || 0}）</h4>
                <button
                  type="button"
                  className="btn btn-quieto"
                  onClick={() => {
                    setLinkSupForm({
                      supplier_id: suppliers[0]?.id || '',
                      purchase_price: String(selectedProduct.cost || ''),
                      min_order_qty: '1',
                      lead_time_days: String(selectedProduct.lead_time_days || 2),
                      commercial_terms: '',
                      availability_status: 'available',
                      is_preferred: (selectedProduct.suppliers?.length || 0) === 0,
                    });
                    setDrawer('link_supplier');
                  }}
                >
                  <Plus size={12} /> 关联供应商
                </button>
              </div>
              {(selectedProduct.suppliers || []).length === 0 ? (
                <p className="cli-d-muted">暂无已关联采购价表的供应商。</p>
              ) : (
                <ul className="trk-cov-list">
                  {selectedProduct.suppliers.map((ps: any) => (
                    <li key={ps.id}>
                      <span>
                        {ps.supplier_name} {ps.is_preferred ? '（首选）' : ''} · 交期 {ps.lead_time_days} 天 · 起订 {ps.min_order_qty}
                      </span>
                      <strong className="mono">{fmtMoney(ps.purchase_price)}</strong>
                    </li>
                  ))}
                </ul>
              )}

              <div className="proposal-drawer-actions">
                <button type="button" className="btn btn-acao" onClick={() => openProductDrawer(selectedProduct)}>
                  <Pencil size={13} /> 编辑商品
                </button>
                <button
                  type="button"
                  className="btn btn-quieto"
                  onClick={async () => {
                    await fetch(`/api/products/${selectedProduct.id}`, { method: 'DELETE' });
                    setDrawer(null);
                    setSelectedProduct(null);
                    await loadAll(true);
                    toast('商品已从目录移除。');
                  }}
                >
                  <Trash2 size={13} /> 移除
                </button>
              </div>
            </div>
          </section>
        </aside>
      )}

      {/* Drawer 3: Categorias Livres do Usuário */}
      {drawer === 'categories' && (
        <aside className="proposal-drawer-backdrop" role="dialog" aria-modal="true" aria-label="管理分类" onClick={() => setDrawer(null)}>
          <section className="proposal-drawer" onClick={(e) => e.stopPropagation()}>
            <div className="proposal-drawer-head">
              <div>
                <span className="proposal-kicker">可自定义商品目录</span>
                <h3>您的分类</h3>
              </div>
              <button type="button" className="btn btn-quieto" aria-label="关闭" onClick={() => setDrawer(null)}>
                <X size={16} />
              </button>
            </div>
            <div className="proposal-fields">
              <form
                style={{ display: 'flex', gap: 8 }}
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!newCatName.trim()) return;
                  const r = await fetch('/api/catalog/v3/categories', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ name: newCatName.trim(), description: newCatDesc.trim() }),
                  });
                  const out = await r.json();
                  if (out.ok) {
                    setNewCatName('');
                    setNewCatDesc('');
                    await loadAll(false);
                    toast('分类已创建。');
                  } else {
                    toast(out.error || '创建分类失败。');
                  }
                }}
              >
                <input
                  className="input"
                  style={{ flex: 1 }}
                  placeholder="新分类（任意行业...）"
                  value={newCatName}
                  onChange={(e) => setNewCatName(e.target.value)}
                />
                <button type="submit" className="btn btn-acao"><Plus size={14} /> 创建</button>
              </form>

              <div className="trk-flat-list">
                {categories.map((c) => (
                  <div key={c.id} className="trk-flat-item">
                    <div className="trk-flat-main">
                      <strong>{c.name}</strong>
                      <span>{c.itemsCount} 件商品</span>
                    </div>
                    <button
                      type="button"
                      className="lead-btn"
                      title="移除空分类"
                      onClick={async () => {
                        const r = await fetch(`/api/catalog/v3/categories/${c.id}`, { method: 'DELETE' });
                        const out = await r.json();
                        if (!r.ok) {
                          toast(out.error || '移除失败。');
                        } else {
                          await loadAll(false);
                          toast('分类已移除。');
                        }
                      }}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </section>
        </aside>
      )}

      {/* Drawer 4: Movimentação Manual de Estoque */}
      {drawer === 'movement' && (
        <aside className="proposal-drawer-backdrop" role="dialog" aria-modal="true" aria-label="调整库存" onClick={() => setDrawer(null)}>
          <section className="proposal-drawer" onClick={(e) => e.stopPropagation()}>
            <div className="proposal-drawer-head">
              <div>
                <span className="proposal-kicker">库存</span>
                <h3>登记库存变动</h3>
              </div>
              <button type="button" className="btn btn-quieto" aria-label="关闭" onClick={() => setDrawer(null)}>
                <X size={16} />
              </button>
            </div>
            <form
              className="proposal-fields"
              onSubmit={async (e) => {
                e.preventDefault();
                if (!movForm.product_id) return;
                const r = await fetch('/api/catalog/v3/movements', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    product_id: movForm.product_id,
                    movement_type: movForm.movement_type,
                    quantity: Number(movForm.quantity || 0),
                    unit_cost: movForm.unit_cost !== '' ? Number(movForm.unit_cost) : undefined,
                    notes: movForm.notes,
                  }),
                });
                const out = await r.json();
                if (!r.ok || !out.ok) {
                  toast(out.error || '库存变动失败。');
                  return;
                }
                setDrawer(null);
                await loadAll(true);
                toast('库存变动已登记。');
              }}
            >
              <label>
                Item
                <select required value={movForm.product_id} onChange={(e) => setMovForm({ ...movForm, product_id: e.target.value })}>
                  <option value="">请选择...</option>
                  {controlledProducts.map((p) => (
                    <option key={p.id} value={p.id}>{p.name}（可用 {p.available_stock} {p.unit}）</option>
                  ))}
                </select>
              </label>
              <div className="sys-form-grid">
                <label>
                  操作类型
                  <select value={movForm.movement_type} onChange={(e) => setMovForm({ ...movForm, movement_type: e.target.value })}>
                    <option value="in">入库（采购 / 补货）</option>
                    <option value="out">手动出库</option>
                    <option value="adjust">调整（设定精确余额）</option>
                    <option value="loss">损耗 / 损坏 / 过期</option>
                    <option value="return">退回库存</option>
                  </select>
                </label>
                <label>
                  {movForm.movement_type === 'adjust' ? '新的绝对余额' : '数量'}
                  <input required type="number" step="0.01" min={movForm.movement_type === 'adjust' ? '0' : '0.01'} className="mono" value={movForm.quantity} onChange={(e) => setMovForm({ ...movForm, quantity: e.target.value })} />
                </label>
              </div>
              <label>
                备注
                <input value={movForm.notes} onChange={(e) => setMovForm({ ...movForm, notes: e.target.value })} placeholder="原因、发票或盘点说明..." />
              </label>
              <div className="proposal-drawer-actions">
                <button type="button" className="btn" onClick={() => setDrawer(null)}>取消</button>
                <button type="submit" className="btn btn-acao">确认变动</button>
              </div>
            </form>
          </section>
        </aside>
      )}

      {/* Drawer 5: Fornecedor (Criar / Editar) */}
      {drawer === 'supplier_form' && (
        <aside className="proposal-drawer-backdrop" role="dialog" aria-modal="true" aria-label="供应商" onClick={() => setDrawer(null)}>
          <section className="proposal-drawer" onClick={(e) => e.stopPropagation()}>
            <div className="proposal-drawer-head">
              <div>
                <span className="proposal-kicker">统一供应商</span>
                <h3>{editingSupId ? '编辑供应商' : '新建供应商'}</h3>
              </div>
              <button type="button" className="btn btn-quieto" aria-label="关闭" onClick={() => setDrawer(null)}>
                <X size={16} />
              </button>
            </div>
            <form
              className="proposal-fields"
              onSubmit={async (e) => {
                e.preventDefault();
                const url = editingSupId ? `/api/catalog/v3/suppliers/${editingSupId}` : '/api/catalog/v3/suppliers';
                const method = editingSupId ? 'PATCH' : 'POST';
                const r = await fetch(url, {
                  method,
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    ...supForm,
                    default_lead_time_days: Number(supForm.default_lead_time_days || 2),
                    min_order_value: Number(supForm.min_order_value || 0),
                  }),
                });
                const out = await r.json();
                if (!r.ok || !out.ok) {
                  toast(out.error || '保存供应商失败。');
                  return;
                }
                setDrawer(null);
                await loadAll(true);
                toast('供应商已保存。');
              }}
            >
              <label>
                名称 / 公司全称
                <input required value={supForm.name} onChange={(e) => setSupForm({ ...supForm, name: e.target.value })} />
              </label>
              <div className="sys-form-grid">
                <label>
                  WhatsApp / 电话
                  <input required className="mono" value={supForm.phone} onChange={(e) => setSupForm({ ...supForm, phone: e.target.value })} placeholder="13800000000" />
                </label>
                <label>
                  邮箱
                  <input type="email" value={supForm.email} onChange={(e) => setSupForm({ ...supForm, email: e.target.value })} />
                </label>
              </div>
              <div className="sys-form-grid">
                <label>
                  默认交货期（天）
                  <input type="number" min="0" className="mono" value={supForm.default_lead_time_days} onChange={(e) => setSupForm({ ...supForm, default_lead_time_days: e.target.value })} />
                </label>
                <label>
                  最低起订金额（¥）
                  <input type="number" min="0" step="0.01" className="mono" value={supForm.min_order_value} onChange={(e) => setSupForm({ ...supForm, min_order_value: e.target.value })} />
                </label>
              </div>
              <label>
                商务条件
                <input value={supForm.payment_terms} onChange={(e) => setSupForm({ ...supForm, payment_terms: e.target.value })} placeholder="例如：收款码即时付款 95 折，或 28 天账期" />
              </label>
              <label className="trk-check-row">
                <input type="checkbox" checked={supForm.authorized_auto_buy} onChange={(e) => setSupForm({ ...supForm, authorized_auto_buy: e.target.checked })} />
                授权自动发送补货订单（在已配置的限额内）
              </label>
              <div className="proposal-drawer-actions">
                <button type="button" className="btn" onClick={() => setDrawer(null)}>取消</button>
                <button type="submit" className="btn btn-acao">保存供应商</button>
              </div>
            </form>
          </section>
        </aside>
      )}

      {/* Drawer 6: Vincular Fornecedor ao Produto */}
      {drawer === 'link_supplier' && selectedProduct && (
        <aside className="proposal-drawer-backdrop" role="dialog" aria-modal="true" aria-label="关联供应商" onClick={() => setDrawer('product_detail')}>
          <section className="proposal-drawer" onClick={(e) => e.stopPropagation()}>
            <div className="proposal-drawer-head">
              <div>
                <span className="proposal-kicker">{selectedProduct.name}</span>
                <h3>关联供应商与采购价</h3>
              </div>
              <button type="button" className="btn btn-quieto" aria-label="关闭" onClick={() => setDrawer('product_detail')}>
                <X size={16} />
              </button>
            </div>
            <form
              className="proposal-fields"
              onSubmit={async (e) => {
                e.preventDefault();
                const r = await fetch(`/api/catalog/v3/products/${selectedProduct.id}/suppliers`, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    ...linkSupForm,
                    purchase_price: Number(linkSupForm.purchase_price || 0),
                    min_order_qty: Number(linkSupForm.min_order_qty || 1),
                    lead_time_days: Number(linkSupForm.lead_time_days || 2),
                  }),
                });
                const out = await r.json();
                if (out.ok) {
                  setSelectedProduct(out.product);
                  setDrawer('product_detail');
                  await loadAll(false);
                  toast('供应商已关联到商品。');
                }
              }}
            >
              <label>
                供应商
                <select required value={linkSupForm.supplier_id} onChange={(e) => setLinkSupForm({ ...linkSupForm, supplier_id: e.target.value })}>
                  <option value="">请选择...</option>
                  {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </label>
              <div className="sys-form-grid">
                <label>
                  采购价（¥/{selectedProduct.unit}）
                  <input required type="number" min="0" step="0.01" className="mono" value={linkSupForm.purchase_price} onChange={(e) => setLinkSupForm({ ...linkSupForm, purchase_price: e.target.value })} />
                </label>
                <label>
                  最低采购数量
                  <input type="number" min="0.01" step="0.01" className="mono" value={linkSupForm.min_order_qty} onChange={(e) => setLinkSupForm({ ...linkSupForm, min_order_qty: e.target.value })} />
                </label>
              </div>
              <div className="sys-form-grid">
                <label>
                  交货期（天）
                  <input type="number" min="0" className="mono" value={linkSupForm.lead_time_days} onChange={(e) => setLinkSupForm({ ...linkSupForm, lead_time_days: e.target.value })} />
                </label>
                <label>
                  供应商提供的可售状态
                  <select value={linkSupForm.availability_status} onChange={(e) => setLinkSupForm({ ...linkSupForm, availability_status: e.target.value })}>
                    <option value="available">有货</option>
                    <option value="limited">有限</option>
                    <option value="unavailable">无货</option>
                  </select>
                </label>
              </div>
              <label>
                商务条件
                <input value={linkSupForm.commercial_terms} onChange={(e) => setLinkSupForm({ ...linkSupForm, commercial_terms: e.target.value })} placeholder="例如：满 ¥ 500 免运费" />
              </label>
              <label className="trk-check-row">
                <input type="checkbox" checked={linkSupForm.is_preferred} onChange={(e) => setLinkSupForm({ ...linkSupForm, is_preferred: e.target.checked })} />
                设为该商品的首选供应商
              </label>
              <div className="proposal-drawer-actions">
                <button type="button" className="btn" onClick={() => setDrawer('product_detail')}>返回</button>
                <button type="submit" className="btn btn-acao">保存关联</button>
              </div>
            </form>
          </section>
        </aside>
      )}

      {/* Drawer 7: Rotinas Automáticas & Limites Operacionais */}
      {drawer === 'automation' && autoForm && (
        <aside className="proposal-drawer-backdrop" role="dialog" aria-modal="true" aria-label="补货例行任务" onClick={() => setDrawer(null)}>
          <section className="proposal-drawer" onClick={(e) => e.stopPropagation()}>
            <div className="proposal-drawer-head">
              <div>
                <span className="proposal-kicker">运营自动化</span>
                <h3>每日例行任务与采购限额</h3>
              </div>
              <button type="button" className="btn btn-quieto" aria-label="关闭" onClick={() => setDrawer(null)}>
                <X size={16} />
              </button>
            </div>
            <div className="proposal-fields">
              <label className="trk-check-row">
                <input type="checkbox" checked={Boolean(autoForm.dailyReportEnabled)} onChange={(e) => setAutoForm({ ...autoForm, dailyReportEnabled: e.target.checked })} />
                发送每日销售与原料消耗报告
              </label>
              <div className="sys-form-grid">
                <label>
                  报告时间
                  <input type="time" className="mono" value={autoForm.dailyReportTime} onChange={(e) => setAutoForm({ ...autoForm, dailyReportTime: e.target.value })} />
                </label>
                <label>
                  接收 WhatsApp
                  <input className="mono" value={autoForm.reportPhone} onChange={(e) => setAutoForm({ ...autoForm, reportPhone: e.target.value })} placeholder="13800000000" />
                </label>
              </div>

              <h4 className="fin-subhead">带限制的自动补货</h4>
              <label className="trk-check-row">
                <input type="checkbox" checked={Boolean(autoForm.autoRestockEnabled)} onChange={(e) => setAutoForm({ ...autoForm, autoRestockEnabled: e.target.checked })} />
                启用自动补货例行任务
              </label>
              <div className="sys-form-grid">
                <label>
                  运行模式
                  <select value={autoForm.autoRestockMode} onChange={(e) => setAutoForm({ ...autoForm, autoRestockMode: e.target.value })}>
                    <option value="suggest_only">仅建议</option>
                    <option value="draft_po">生成草稿采购订单</option>
                    <option value="auto_send">发送给已授权的供应商</option>
                  </select>
                </label>
                <label>
                  每单金额上限（¥）
                  <input type="number" min="0" step="10" className="mono" value={autoForm.autoRestockMaxValueBrl} onChange={(e) => setAutoForm({ ...autoForm, autoRestockMaxValueBrl: Number(e.target.value) })} />
                </label>
              </div>

              <div className="proposal-drawer-actions">
                <button
                  type="button"
                  className="btn btn-acao"
                  onClick={async () => {
                    await handleSaveSettings(autoForm, '运营例行任务已保存。');
                  }}
                >
                  保存规则
                </button>
                <button
                  type="button"
                  className="btn"
                  onClick={async () => {
                    const r = await fetch('/api/catalog/v3/routines/run', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ sendReport: false, executeAutoRestock: true }),
                    });
                    const out = await r.json();
                    if (out.ok) {
                      await loadAll(true);
                      toast(out.summary);
                    }
                  }}
                >
                  <RefreshCw size={13} /> 立即执行
                </button>
              </div>

              {automationRuns.length > 0 && (
                <>
                  <h4 className="fin-subhead">最近执行记录</h4>
                  <div className="trk-flat-list">
                    {automationRuns.slice(0, 6).map((r) => (
                      <div key={r.id} className="trk-flat-item">
                        <div className="trk-flat-main">
                          <strong>{r.summary}</strong>
                          <span>{r.kind}</span>
                        </div>
                        <span className="mono" style={{ fontSize: 11, color: 'var(--tinta-3)' }}>{fmtDate(r.created_at)}</span>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          </section>
        </aside>
      )}

      {/* Drawer 8: Relatório Operacional do Dia */}
      {drawer === 'daily_report' && dailyReport && (
        <aside className="proposal-drawer-backdrop" role="dialog" aria-modal="true" aria-label="每日报告" onClick={() => setDrawer(null)}>
          <section className="proposal-drawer" onClick={(e) => e.stopPropagation()}>
            <div className="proposal-drawer-head">
              <div>
                <span className="proposal-kicker">每日汇总 · {dailyReport.date}</span>
                <h3>今日销售与原料消耗</h3>
              </div>
              <button type="button" className="btn btn-quieto" aria-label="关闭" onClick={() => setDrawer(null)}>
                <X size={16} />
              </button>
            </div>
            <div className="proposal-fields">
              <ul className="trk-cov-list">
                <li><span>今日销售额</span><strong className="mono">{fmtMoney(dailyReport.totalRevenueBrl)}</strong></li>
                <li><span>今日订单成本</span><strong className="mono">{fmtMoney(dailyReport.totalOrdersCostBrl)}</strong></li>
                <li><span>需补货的关键商品</span><strong className="mono">{dailyReport.criticalRestockCount}</strong></li>
              </ul>

              <h4 className="fin-subhead">今日售出商品</h4>
              {dailyReport.soldProducts.length === 0 ? (
                <p className="cli-d-muted">今日暂无订单。</p>
              ) : (
                <ul className="trk-cov-list">
                  {dailyReport.soldProducts.map((p: any, i: number) => (
                    <li key={i}>
                      <span>{p.item_name}（{p.qty} 件）</span>
                      <strong className="mono">{fmtMoney(p.revenue)}</strong>
                    </li>
                  ))}
                </ul>
              )}

              <h4 className="fin-subhead">今日消耗的原料 / 库存</h4>
              {dailyReport.consumedItems.length === 0 ? (
                <p className="cli-d-muted">今日暂无消耗记录。</p>
              ) : (
                <ul className="trk-cov-list">
                  {dailyReport.consumedItems.map((c: any, i: number) => (
                    <li key={i}>
                      <span>{c.product_name}</span>
                      <strong className="mono">{c.qty} {c.unit}</strong>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        </aside>
      )}
    </div>
  );
}
