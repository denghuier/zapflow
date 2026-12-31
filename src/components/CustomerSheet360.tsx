import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Brain,
  Briefcase,
  Building2,
  Calendar,
  CalendarClock,
  CheckCircle2,
  Circle,
  Compass,
  ExternalLink,
  FileText,
  Flame,
  Globe,
  Mail,
  MapPin,
  MessageSquare,
  Pencil,
  Phone,
  Plus,
  Printer,
  ShoppingBag,
  Sparkles,
  Tag,
  Trash2,
  UserRound,
  Wallet,
  History,
  Gauge,
  ArrowRightLeft,
} from 'lucide-react';
import type { BootstrapData, Contact, MeetingItem, OrderItem, ProposalItem } from '../types';
import { buscarCep, digitosDoCep, mascaraCep, podeTrocar } from '../lib/cep';
import { LinhaDoTempoCliente } from './LinhaDoTempoCliente';
import { CabineCliente } from './CabineCliente';
import { CamposProprios } from './CamposProprios';
import { TransferirCliente } from './TransferirCliente';
import { A4_LAYOUT_THEMES, type A4ThemeId } from '../lib/a4-layout-themes';
import {
  cleanClientText,
  openClient360PrintWindow,
  type Client360Message,
  type Client360Payload,
} from '../lib/client-dossier-pdf';
import { CHANNELS, ChannelId, ChannelMark, brl, cleanName, fmtPhone, initials, relTime } from './origin';

type SheetTab = 'resumo' | 'dados' | 'negocios' | 'interacoes' | 'historico';

type Props = {
  contact: Contact;
  orders: OrderItem[];
  revenue: number;
  ticket: number;
  status: 'lead' | 'ativo' | 'em_risco' | 'inativo' | 'perdido';
  statusLabel: string;
  statusTone: string;
  channel: ChannelId;
  data: BootstrapData;
  onBack: () => void;
  reload: () => Promise<void> | void;
  toast: (m: string) => void;
  openChat: (id: string) => void;
  newOrderFor: (name: string) => void;
  openProposals?: () => void;
};

const STAGE_PADRAO = [
  { id: 'novo', label: '新线索' },
  { id: 'qualificacao', label: '评估中' },
  { id: 'proposta', label: '提案' },
  { id: 'reuniao', label: '会议' },
  { id: 'fechado', label: '已成交' },
  { id: 'perdido', label: '已流失' },
];

const TEMP_OPTIONS = [
  { id: 'frio', label: '冷淡' },
  { id: 'morno', label: '温和' },
  { id: 'quente', label: '热情' },
  { id: 'vip', label: 'VIP' },
];

const MANUAL_ORIGINS = [
  { label: '转介绍', source: 'indicacao', medium: 'referral' },
  { label: 'Instagram', source: 'instagram', medium: 'social' },
  { label: 'Google', source: 'google', medium: 'organic' },
  { label: '官网', source: 'site', medium: 'site' },
  { label: '实体店', source: 'loja-fisica', medium: 'offline' },
];

const DOC_TYPE_LABEL: Record<string, string> = {
  proposta: '提案',
  contrato: '合同',
  aviso: '通知',
};

const PROP_STATUS_LABEL: Record<string, string> = {
  draft: '草稿',
  sent: '已发送',
  accepted: '已接受',
  rejected: '已拒绝',
};

export function CustomerSheet360({
  contact,
  orders: propOrders,
  revenue,
  ticket,
  status,
  statusLabel,
  statusTone,
  channel,
  data,
  onBack,
  reload,
  toast,
  openChat,
  newOrderFor,
  openProposals,
}: Props) {
  const [tab, setTab] = useState<SheetTab>('resumo');
  const [transferindo, setTransferindo] = useState(false);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [printMenuOpen, setPrintMenuOpen] = useState(false);
  const [newTask, setNewTask] = useState('');

  // Live 360° detail fetched from SQLite
  const [liveContact, setLiveContact] = useState<Contact>(contact);
  const [liveOrders, setLiveOrders] = useState<OrderItem[]>(propOrders);
  const [proposals, setProposals] = useState<ProposalItem[]>(() =>
    (data.proposals || []).filter((p) => p.contact_id === contact.id)
  );
  const [meetings, setMeetings] = useState<MeetingItem[]>(() =>
    (data.meetings || []).filter((m) => m.contact_id === contact.id)
  );
  const [messages, setMessages] = useState<Client360Message[]>([]);
  const [recommendedProduct, setRecommendedProduct] = useState<Client360Payload['recommendedProduct']>(null);
  const [systemConfig, setSystemConfig] = useState<Client360Payload['systemConfig']>({});

  const load360 = useCallback(async () => {
    try {
      const r = await fetch(`/api/customers/${contact.id}/360`);
      const out = await r.json();
      if (out.ok && out.contact) {
        setLiveContact(out.contact);
        setLiveOrders(out.orders || []);
        setProposals(out.proposals || []);
        setMeetings(out.meetings || []);
        setMessages(out.messages || []);
        setRecommendedProduct(out.recommendedProduct || null);
        setSystemConfig(out.systemConfig || {});
      }
    } catch {
      // keep bootstrap fallback
    }
  }, [contact.id]);

  useEffect(() => {
    setLiveContact(contact);
    setLiveOrders(propOrders);
    load360();
  }, [contact.id, load360]);

  const c = liveContact;
  const d = (c.dossier || {}) as Record<string, any>;
  const checklist: { text: string; done?: boolean }[] = Array.isArray(d.checklist) ? d.checklist : [];
  const tags: string[] = Array.isArray(d.tags) ? d.tags : [];

  const [form, setForm] = useState({
    name: c.name || '',
    company: d.company || '',
    phone: c.phone || '',
    email: c.email || '',
    doc: c.doc || '',
    role: d.role || '',
    decisionMaker: d.decisionMaker || '',
    city: c.city || '',
    state: d.state || '',
    address: d.address || '',
    cep: d.cep || '',
    niche: c.niche || '',
    segment: d.segment || '',
    cnae: d.cnae || '',
    website: d.website || '',
    instagram: d.instagram || '',
    stage: c.stage || 'novo',
    deal_value: String(c.deal_value || 0),
    temperature: d.temperature || 'morno',
    budget: d.budget || '',
    paymentPref: d.paymentPref || '',
    origin_source: c.origin_source || '',
    origin_medium: c.origin_medium || '',
    origin_campaign: c.origin_campaign || '',
    pain: d.pain || '',
    summary: d.summary || '',
    objections: d.objections || '',
    nextStep: d.nextStep || '',
    tags: tags.join(', '),
    notes: cleanClientText(c.notes),
  });

  useEffect(() => {
    const curD = (c.dossier || {}) as Record<string, any>;
    setForm({
      name: c.name || '',
      company: curD.company || '',
      phone: c.phone || '',
      email: c.email || '',
      doc: c.doc || '',
      role: curD.role || '',
      decisionMaker: curD.decisionMaker || '',
      city: c.city || '',
      state: curD.state || '',
      address: curD.address || '',
      cep: curD.cep || '',
      niche: c.niche || '',
      segment: curD.segment || '',
      cnae: curD.cnae || '',
      website: curD.website || '',
      instagram: curD.instagram || '',
      stage: c.stage || 'novo',
      deal_value: String(c.deal_value || 0),
      temperature: curD.temperature || 'morno',
      budget: curD.budget || '',
      paymentPref: curD.paymentPref || '',
      origin_source: c.origin_source || '',
      origin_medium: c.origin_medium || '',
      origin_campaign: c.origin_campaign || '',
      pain: curD.pain || '',
      summary: curD.summary || '',
      objections: curD.objections || '',
      nextStep: curD.nextStep || '',
      tags: (Array.isArray(curD.tags) ? curD.tags : []).join(', '),
      notes: cleanClientText(c.notes),
    });
  }, [c]);

  // CEP: com 8 dígitos, busca cidade, UF e rua e preenche o que estiver vazio
  // (ou o que veio do CEP anterior). Ao salvar, o cliente entra no mapa por esse endereço.
  const [cepStatus, setCepStatus] = useState<{ tipo: 'buscando' | 'ok' | 'erro'; texto: string } | null>(null);
  const cepConsultado = React.useRef<{ cep: string; city: string; state: string; address: string } | null>(null);
  const mudarCep = async (valor: string) => {
    const comMascara = mascaraCep(valor);
    const digitos = digitosDoCep(comMascara);
    setForm((f) => ({ ...f, cep: comMascara }));
    if (digitos.length !== 8) {
      setCepStatus(null);
      return;
    }
    if (cepConsultado.current?.cep === digitos) return;
    setCepStatus({ tipo: 'buscando', texto: '正在查询地址…' });
    try {
      const e = await buscarCep(digitos);
      const anterior = cepConsultado.current;
      const novo = { cep: digitos, city: e.cidade, state: e.uf, address: e.endereco };
      cepConsultado.current = novo;
      setForm((f) => (digitosDoCep(f.cep) !== digitos ? f : {
        ...f,
        city: novo.city && podeTrocar(f.city, anterior?.city) ? novo.city : f.city,
        state: novo.state && podeTrocar(f.state, anterior?.state) ? novo.state : f.state,
        address: novo.address && podeTrocar(f.address, anterior?.address) ? novo.address : f.address,
      }));
      setCepStatus({ tipo: 'ok', texto: [e.cidade, e.uf].filter(Boolean).join(' / ') || '已找到邮编' });
    } catch (err) {
      setCepStatus({ tipo: 'erro', texto: err instanceof Error ? err.message : '未找到该邮编。' });
    }
  };

  // As etapas do funil em que este cliente anda (o Principal ou outro); "Perdido" continua disponível.
  const STAGE_OPTIONS = (() => {
    const base = (c.funil_id && data.funis?.find((f) => f.id === c.funil_id)?.etapas) || (data.commercialStages?.length ? data.commercialStages : STAGE_PADRAO.filter((x) => x.id !== 'perdido'));
    const lista = base.some((x) => x.id === 'perdido') ? base : [...base, { id: 'perdido', label: '已流失' }];
    return lista.some((x) => x.id === c.stage) || !c.stage ? lista : [...lista, { id: c.stage, label: c.stage }];
  })();
  const patchCustomer = async (body: Record<string, unknown>, msg: string) => {
    setSaving(true);
    try {
      const r = await fetch(`/api/customers/${c.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const out = await r.json();
      if (!r.ok) {
        toast(out.error || '保存失败。');
        return false;
      }
      setLiveContact(out);
      toast(msg);
      await reload();
      return true;
    } finally {
      setSaving(false);
    }
  };

  const pipelineVal = useMemo(
    () => proposals.filter((p) => ['draft', 'sent'].includes(p.status)).reduce((s, p) => s + Number(p.amount || 0), 0),
    [proposals]
  );

  const timeline = useMemo(() => {
    const items: { at: string; label: string; sub?: string }[] = [];
    if (c.origin_at) {
      items.push({ at: c.origin_at, label: `来源：${CHANNELS[channel].label}`, sub: c.origin_campaign || c.origin_ref || '' });
    }
    items.push({ at: c.created_at, label: '进入 CRM 客户名单', sub: c.niche ? `行业：${c.niche}` : '' });
    for (const o of liveOrders) {
      items.push({ at: o.created_at, label: `订单 · ${o.item_name}`, sub: `${o.quantity}× · ${brl(o.total_amount)}` });
    }
    for (const p of proposals) {
      items.push({
        at: p.created_at,
        label: `${DOC_TYPE_LABEL[p.doc_type || 'proposta'] || '文档'} · ${p.title}`,
        sub: `${PROP_STATUS_LABEL[p.status] || p.status}${p.amount ? ` · ${brl(p.amount)}` : ''}`,
      });
    }
    for (const m of meetings) {
      items.push({ at: m.scheduled_at, label: `会议 · ${m.title}`, sub: m.status || '已安排' });
    }
    if (c.last_message_at) {
      items.push({
        at: c.last_message_at,
        label: 'WhatsApp 最近对话',
        sub: `当前阶段：${STAGE_OPTIONS.find((s) => s.id === c.stage)?.label || c.stage}`,
      });
    }
    return items.sort((a, b) => String(b.at).localeCompare(String(a.at)));
  }, [c, channel, liveOrders, proposals, meetings]);

  const handlePrintDossier = (themeId: A4ThemeId = 'executivo') => {
    setPrintMenuOpen(false);
    const payload: Client360Payload = {
      contact: c,
      orders: liveOrders,
      proposals,
      meetings,
      messages,
      recommendedProduct,
      systemConfig,
      revenue,
      ticket,
      statusLabel,
      channelLabel: CHANNELS[channel].label,
      timeline,
    };
    const ok = openClient360PrintWindow(payload, themeId);
    if (!ok) toast('请允许弹出窗口以打开 A4 档案打印。');
  };

  const addChecklistItem = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = newTask.trim();
    if (!text) return;
    const next = [...checklist, { text, done: false }];
    setNewTask('');
    await patchCustomer({ checklist: next }, '已为客户添加待办。');
  };

  const toggleChecklistItem = async (idx: number) => {
    const next = checklist.map((it, i) => (i === idx ? { ...it, done: !it.done } : it));
    await patchCustomer({ checklist: next }, '清单已更新。');
  };

  const removeChecklistItem = async (idx: number) => {
    const next = checklist.filter((_, i) => i !== idx);
    await patchCustomer({ checklist: next }, '项目已移除。');
  };

  return (
    <div className="miolo cli360">
      {/* Cabeçalho organizado em 2 níveis (Desktop + Mobile) */}
      <header className="cli360-header">
        <div className="cli360-header-top">
          <button type="button" className="cli360-back-btn" onClick={onBack}>
            <ArrowLeft size={15} /> 返回客户
          </button>

          <div className="cli360-status-controls">
            <span className={`cli-status tom-${statusTone}`}><i />{statusLabel}</span>
            <select
              className="cli360-pill-select"
              aria-label="销售漏斗阶段"
              value={c.stage || 'novo'}
              disabled={saving}
              onChange={(e) => patchCustomer({ stage: e.target.value }, '阶段已更新。')}
            >
              {STAGE_OPTIONS.map((s) => (
                <option key={s.id} value={s.id}>阶段：{s.label}</option>
              ))}
            </select>
            <select
              className="cli360-pill-select"
              aria-label="线索热度"
              value={d.temperature || 'morno'}
              disabled={saving}
              onChange={(e) => patchCustomer({ temperature: e.target.value }, '热度已更新。')}
            >
              {TEMP_OPTIONS.map((t) => (
                <option key={t.id} value={t.id}>热度：{t.label}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="cli360-header-main">
          <div className="cli360-identity">
            <span className={`trk-avatar xl st-${status}`}>{initials(c.name)}</span>
            <div className="cli360-title">
              <h2>{cleanName(c.name)}</h2>
              <p>
                <span className="mono">{fmtPhone(c.phone)}</span>
                {c.email && <span> · {c.email}</span>}
                {c.city && <span> · {c.city}{d.state ? `/${d.state}` : ''}</span>}
                {c.doc && <span className="mono"> · {c.doc}</span>}
              </p>
            </div>
          </div>

          <div className="cli360-actions">
            <div className="cli360-print-wrap">
              <button
                type="button"
                className="btn"
                aria-expanded={printMenuOpen}
                onClick={() => setPrintMenuOpen((v) => !v)}
              >
                <Printer size={14} /> 打印 PDF
              </button>
              {printMenuOpen && (
                <div className="cli360-print-menu" role="menu">
                  <div className="cli360-print-menu-head">选择 A4 档案主题</div>
                  {A4_LAYOUT_THEMES.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      role="menuitem"
                      className="cli360-print-opt"
                      onClick={() => handlePrintDossier(t.id)}
                    >
                      <span
                        className="cli360-print-swatch"
                        style={{ background: t.swatchHeader, borderBottomColor: t.swatchAccent }}
                      />
                      <div>
                        <strong>{t.name}</strong>
                        <span>{t.tagline}</span>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <button type="button" className="btn" onClick={() => newOrderFor(c.name)}>
              <ShoppingBag size={14} /> 新建订单
            </button>
            {openProposals && (
              <button type="button" className="btn" onClick={openProposals}>
                <FileText size={14} /> A4 提案
              </button>
            )}
            {!c.transferido_para_nome && (
              <button type="button" className="btn" onClick={() => setTransferindo(true)}>
                <ArrowRightLeft size={14} /> 转移
              </button>
            )}
            <button type="button" className="btn btn-acao" onClick={() => openChat(c.id)}>
              <MessageSquare size={14} /> 对话
            </button>
          </div>
        </div>
      </header>

      {c.transferido_para_nome && (
        <div className="cli360-faixa" role="status">
          <ArrowRightLeft size={15} /> 已转移给 <strong>{c.transferido_para_nome}</strong>
          {c.transferido_em && <> 于 {new Date(c.transferido_em).toLocaleDateString('zh-CN')}</>}
          {c.transferido_motivo && <small>· {c.transferido_motivo}</small>}
        </div>
      )}
      {c.recebido_de_nome && !c.transferido_para_nome && (
        <div className="cli360-faixa" role="status">
          <ArrowRightLeft size={15} /> 来自 <strong>{c.recebido_de_nome}</strong>
          {c.recebido_em && <> 于 {new Date(c.recebido_em).toLocaleDateString('zh-CN')}</>}
          <small>· 原门店的备注和对话保存在历史记录中</small>
        </div>
      )}
      {transferindo && (
        <TransferirCliente
          clienteId={c.id}
          onFechar={() => setTransferindo(false)}
          onFeito={async (msg) => {
            setTransferindo(false);
            toast(msg);
            await Promise.all([reload(), load360()]);
          }}
        />
      )}

      {/* Sub-abas limpas da folha 360° */}
      <div className="cli360-nav">
        <div className="segmentado" role="tablist" aria-label="客户视图">
          <button type="button" role="tab" aria-selected={tab === 'resumo'} className={tab === 'resumo' ? 'active' : ''} onClick={() => setTab('resumo')}>
            <Gauge size={14} /> 概览
          </button>
          <button type="button" role="tab" aria-selected={tab === 'dados'} className={tab === 'dados' ? 'active' : ''} onClick={() => setTab('dados')}>
            <UserRound size={14} /> 资料与简况
          </button>
          <button type="button" role="tab" aria-selected={tab === 'negocios'} className={tab === 'negocios' ? 'active' : ''} onClick={() => setTab('negocios')}>
            <FileText size={14} /> 业务 <em className="cli360-tab-n">{liveOrders.length + proposals.length}</em>
          </button>
          <button type="button" role="tab" aria-selected={tab === 'interacoes'} className={tab === 'interacoes' ? 'active' : ''} onClick={() => setTab('interacoes')}>
            <MessageSquare size={14} /> 对话与日程 <em className="cli360-tab-n">{messages.length + meetings.length}</em>
          </button>
          <button type="button" role="tab" aria-selected={tab === 'historico'} className={tab === 'historico' ? 'active' : ''} onClick={() => setTab('historico')}>
            <History size={14} /> 时间线
          </button>
        </div>
        <div className="cli360-tags-inline">
          {tags.slice(0, 6).map((t) => (
            <span key={t} className="cli-tag">#{t}</span>
          ))}
          <a className="btn btn-quieto" href={`https://wa.me/${c.phone}`} target="_blank" rel="noreferrer">
            <Phone size={13} /> WhatsApp Web <ExternalLink size={12} />
          </a>
        </div>
      </div>

      {/* === ABA 1: MAPA MENTAL & VISÃO 360° === */}
      {tab === 'resumo' && (
        <>
          <div className="bento-grid-4">
            <div className="bento-card trk-kpi">
              <div className="bento-head">
                <div>
                  <div className="bento-title">累计消费（LTV）</div>
                  <div className="bento-sub">已实现收入</div>
                </div>
                <span className="trk-kpi-ico"><Wallet size={16} /></span>
              </div>
              <div className="bento-big">{revenue > 0 ? brl(revenue) : '¥ 0.00'}</div>
              <div className="bento-meta-row">
                <span className="bento-meta-k">平均客单价</span>
                <span className="bento-meta-v mono">{ticket > 0 ? brl(ticket) : '—'}</span>
              </div>
            </div>

            <div className="bento-card trk-kpi">
              <div className="bento-head">
                <div>
                  <div className="bento-title">销售管道 / 商机</div>
                  <div className="bento-sub">提案与潜在金额</div>
                </div>
                <span className="trk-kpi-ico"><Flame size={16} /></span>
              </div>
              <div className="bento-big">{brl(pipelineVal || Number(c.deal_value || 0))}</div>
              <div className="bento-meta-row">
                <span className="bento-meta-k">提案 / 合同</span>
                <span className="bento-meta-v mono">{proposals.length} 份文档</span>
              </div>
            </div>

            <div className="bento-card trk-kpi">
              <div className="bento-head">
                <div>
                  <div className="bento-title">订单与会议</div>
                  <div className="bento-sub">运营历史</div>
                </div>
                <span className="trk-kpi-ico"><ShoppingBag size={16} /></span>
              </div>
              <div className="bento-big">{liveOrders.length} <span className="proposal-big-unit">笔订单</span></div>
              <div className="bento-meta-row">
                <span className="bento-meta-k">已安排会议</span>
                <span className="bento-meta-v mono">{meetings.length}</span>
              </div>
            </div>

            <div className="bento-card trk-kpi">
              <div className="bento-head">
                <div>
                  <div className="bento-title">关系维护</div>
                  <div className="bento-sub">加入名单 {relTime(c.created_at)}</div>
                </div>
                <span className="trk-kpi-ico"><MessageSquare size={16} /></span>
              </div>
              <div className="bento-big">{messages.length} <span className="proposal-big-unit">条消息</span></div>
              <div className="bento-meta-row">
                <span className="bento-meta-k">最近互动</span>
                <span className="bento-meta-v">{relTime(c.last_message_at || c.created_at)}</span>
              </div>
            </div>
          </div>

          {/* Quem é: perfil, origem, briefing e contato — cada cartão leva para onde o dado mora. */}
          <section className="cli360-quem" aria-label="客户画像">

                <button type="button" className="mm-node" onClick={() => setTab('dados')}>
                  <div className="mm-node-head"><Building2 size={15} /> <strong>档案</strong></div>
                  <ul>
                    <li><span>证件：</span> <b className="mono">{c.doc || '未填写'}</b></li>
                    <li><span>所在地：</span> <b>{c.city ? `${c.city}${d.state ? `/${d.state}` : ''}` : '未填写'}</b></li>
                    <li><span>邮箱：</span> <b>{c.email || '未填写'}</b></li>
                    <li><span>行业 / CNAE：</span> <b>{cleanClientText(d.cnae || d.segment || c.niche) || '通用'}</b></li>
                  </ul>
                </button>

                <button type="button" className="mm-node" onClick={() => setTab('dados')}>
                  <div className="mm-node-head"><Compass size={15} /> <strong>客户来源</strong></div>
                  <ul>
                    <li><span>渠道：</span> <b>{CHANNELS[channel].label}</b></li>
                    <li><span>来源：</span> <b className="mono">{c.origin_source || '直接访问'}</b></li>
                    <li><span>媒介：</span> <b className="mono">{c.origin_medium || '—'}</b></li>
                    <li><span>活动：</span> <b>{c.origin_campaign || c.origin_ref || '无活动'}</b></li>
                  </ul>
                </button>

                <button type="button" className="mm-node" onClick={() => { setTab('dados'); setEditing(true); }}>
                  <div className="mm-node-head"><Sparkles size={15} /> <strong>简况</strong></div>
                  <ul>
                    <li><span>痛点：</span> <b>{cleanClientText(d.pain) || '梳理主要痛点'}</b></li>
                    <li><span>异议：</span> <b>{cleanClientText(d.objections) || '暂无记录'}</b></li>
                    <li><span>下一步：</span> <b>{cleanClientText(d.nextStep) || '确定下次联系'}</b></li>
                    <li><span>理想商品：</span> <b>{recommendedProduct?.name || '定制'}</b></li>
                  </ul>
                </button>
                <button type="button" className="mm-node" onClick={() => setTab('interacoes')}>
                  <div className="mm-node-head"><Calendar size={15} /> <strong>联系</strong></div>
                  <ul>
                    <li><span>消息：</span> <b className="mono">{messages.length}</b></li>
                    <li><span>会议：</span> <b className="mono">{meetings.length}</b></li>
                    <li><span>最近消息：</span> <b>{relTime(c.last_message_at || c.created_at)}</b></li>
                    <li><span>标签：</span> <b>{tags.length ? tags.slice(0, 3).map((t) => `#${t}`).join(' ') : '无标签'}</b></li>
                  </ul>
                </button>
          </section>

          <CabineCliente clienteId={c.id} parte="operacao" abrirConversa={() => openChat(c.id)} onClienteMudou={() => Promise.all([reload(), load360()])} />

          {/* Próximas ações e anotações */}
          <div className="cli360-split-1">


            <section className="trk-panel">
              <div className="cli360-section-head">
                <div>
                  <h3>客户清单与备注</h3>
                  <p>待办事项与简要商业摘要。</p>
                </div>
              </div>

              {c.notes && (
                <div className="cli360-note-box">
                  <strong>摘要 / 备注</strong>
                  <p>{cleanClientText(c.notes)}</p>
                </div>
              )}

              <form className="cli360-task-form" onSubmit={addChecklistItem}>
                <input
                  className="input"
                  value={newTask}
                  onChange={(e) => setNewTask(e.target.value)}
                  placeholder="添加下一步行动（例如：发送合同、周四致电）…"
                />
                <button type="submit" className="btn" disabled={saving || !newTask.trim()}>
                  <Plus size={14} /> 添加
                </button>
              </form>

              {checklist.length === 0 ? (
                <p className="cli-d-muted">该客户暂无待办事项。</p>
              ) : (
                <ul className="cli360-checklist">
                  {checklist.map((it, idx) => (
                    <li key={idx} className={it.done ? 'done' : ''}>
                      <button type="button" className="cli360-check-btn" onClick={() => toggleChecklistItem(idx)}>
                        {it.done ? <CheckCircle2 size={16} /> : <Circle size={16} />}
                        <span>{it.text}</span>
                      </button>
                      <button type="button" className="trk-icon-btn danger" onClick={() => removeChecklistItem(idx)} title="移除">
                        <Trash2 size={13} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </>
      )}

      {/* === ABA 2: FICHA COMPLETA (TODOS OS DADOS DO CLIENTE) === */}
      {tab === 'dados' && (
        <>
        <section className="trk-panel">
          <div className="cli360-section-head">
            <div>
              <h3>完整档案与资格评估</h3>
              <p>所有注册、税务、地址、社交网络、UTM 及商业档案信息。</p>
            </div>
            {!editing ? (
              <button type="button" className="btn btn-acao" onClick={() => setEditing(true)}>
                <Pencil size={14} /> 编辑完整档案
              </button>
            ) : (
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" className="btn" onClick={() => setEditing(false)}>取消</button>
                <button
                  type="button"
                  className="btn btn-acao"
                  disabled={saving}
                  onClick={async () => {
                    const ok = await patchCustomer(
                      {
                        ...form,
                        deal_value: Number(form.deal_value || 0),
                        tags: form.tags.split(',').map((t) => t.trim()).filter(Boolean),
                      },
                      '完整档案已保存。'
                    );
                    if (ok) setEditing(false);
                  }}
                >
                  {saving ? '保存中…' : '保存修改'}
                </button>
              </div>
            )}
          </div>

          {!editing ? (
            <div className="cli360-info-grid">
              <div className="cli360-info-card">
                <h4><UserRound size={14} /> 身份与税务</h4>
                <dl>
                  <dt>姓名 / 公司名称</dt><dd>{cleanName(c.name)}</dd>
                  <dt>企业 / 商号</dt><dd>{d.company || '—'}</dd>
                  <dt>身份证号 / 统一社会信用代码</dt><dd className="mono">{c.doc || '—'}</dd>
                  <dt>WhatsApp / 电话</dt><dd className="mono">{fmtPhone(c.phone)}</dd>
                  <dt>邮箱</dt><dd>{c.email || '—'}</dd>
                  <dt>职位 / 决策人</dt><dd>{d.decisionMaker || d.role || '—'}</dd>
                  <dt>行业 / 细分</dt><dd>{d.segment || c.niche || '—'}</dd>
                  <dt>CNAE / 经营活动</dt><dd>{cleanClientText(d.cnae) || '—'}</dd>
                </dl>
              </div>

              <div className="cli360-info-card">
                <h4><MapPin size={14} /> 地址与线上信息</h4>
                <dl>
                  <dt>城市 / 州</dt><dd>{[c.city, d.state].filter(Boolean).join(' / ') || '—'}</dd>
                  <dt>地址</dt><dd>{d.address || '—'}</dd>
                  <dt>邮编</dt><dd className="mono">{d.cep || '—'}</dd>
                  <dt>网站</dt><dd>{d.website || '—'}</dd>
                  <dt>Instagram / 社交账号</dt><dd>{d.instagram || '—'}</dd>
                  <dt>标签</dt><dd>{tags.length ? tags.map((t) => `#${t}`).join(' ') : '—'}</dd>
                </dl>
              </div>

              <div className="cli360-info-card">
                <h4><Sparkles size={14} /> 资格评估与 AI 档案</h4>
                <dl>
                  <dt>痛点 / 需求</dt><dd>{cleanClientText(d.pain) || '—'}</dd>
                  <dt>商业摘要</dt><dd>{cleanClientText(d.summary) || '—'}</dd>
                  <dt>异议</dt><dd>{cleanClientText(d.objections) || '—'}</dd>
                  <dt>下一步</dt><dd>{cleanClientText(d.nextStep) || '—'}</dd>
                  <dt>预算 / 成交金额</dt><dd className="mono">{d.budget || brl(Number(c.deal_value || 0))}</dd>
                  <dt>付款偏好</dt><dd>{d.paymentPref || '—'}</dd>
                </dl>
              </div>

              <div className="cli360-info-card">
                <h4><Globe size={14} /> 来源与追踪</h4>
                {channel !== 'direct' ? (
                  <div className="cli-d-origin" style={{ marginBottom: 10 }}>
                    <ChannelMark channel={channel} size={36} />
                    <div>
                      <strong>{CHANNELS[channel].label}</strong>
                      <span>{c.origin_campaign || '无活动'}</span>
                    </div>
                  </div>
                ) : (
                  <div className="cli-chips" style={{ marginBottom: 10 }}>
                    {MANUAL_ORIGINS.map((o) => (
                      <button
                        key={o.source}
                        type="button"
                        className="cli-chip"
                        onClick={() => patchCustomer({ origin_source: o.source, origin_medium: o.medium }, '来源已记录。')}
                      >
                        {o.label}
                      </button>
                    ))}
                  </div>
                )}
                <dl>
                  <dt>utm_source</dt><dd className="mono">{c.origin_source || '—'}</dd>
                  <dt>utm_medium</dt><dd className="mono">{c.origin_medium || '—'}</dd>
                  <dt>utm_campaign</dt><dd className="mono">{c.origin_campaign || '—'}</dd>
                  <dt>备注</dt><dd>{cleanClientText(c.notes) || '—'}</dd>
                </dl>
              </div>
            </div>
          ) : (
            <div className="cli360-edit-grid">
              <label className="trk-field"><span>姓名 / 公司名称</span><input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
              <label className="trk-field"><span>企业 / 商号</span><input className="input" value={form.company} onChange={(e) => setForm({ ...form, company: e.target.value })} /></label>
              <label className="trk-field"><span>身份证号 / 统一社会信用代码</span><input className="input mono" value={form.doc} onChange={(e) => setForm({ ...form, doc: e.target.value })} /></label>
              <label className="trk-field"><span>WhatsApp / 电话</span><input className="input mono" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></label>
              <label className="trk-field"><span>邮箱</span><input className="input" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></label>
              <label className="trk-field"><span>职位 / 决策人</span><input className="input" value={form.decisionMaker} onChange={(e) => setForm({ ...form, decisionMaker: e.target.value })} placeholder="例如：合伙人/董事" /></label>
              <label className="trk-field"><span>城市</span><input className="input" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} /></label>
              <label className="trk-field"><span>州 / 省份</span><input className="input" maxLength={2} value={form.state} onChange={(e) => setForm({ ...form, state: e.target.value.toUpperCase() })} placeholder="SP" /></label>
              <label className="trk-field">
                <span>邮编</span>
                <input className="input mono" inputMode="numeric" autoComplete="postal-code" placeholder="000000" value={form.cep} onChange={(e) => mudarCep(e.target.value)} />
                {cepStatus && <small className={`cli360-cep-status ${cepStatus.tipo}`} aria-live="polite">{cepStatus.texto}</small>}
              </label>
              <label className="trk-field span-2"><span>完整地址</span><input className="input" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} /></label>
              <label className="trk-field"><span>行业 / 细分</span><input className="input" value={form.segment || form.niche} onChange={(e) => setForm({ ...form, segment: e.target.value, niche: e.target.value })} /></label>
              <label className="trk-field"><span>CNAE / 经营活动</span><input className="input" value={form.cnae} onChange={(e) => setForm({ ...form, cnae: e.target.value })} /></label>
              <label className="trk-field"><span>网站</span><input className="input" value={form.website} onChange={(e) => setForm({ ...form, website: e.target.value })} placeholder="https://…" /></label>
              <label className="trk-field"><span>Instagram / 社交账号</span><input className="input" value={form.instagram} onChange={(e) => setForm({ ...form, instagram: e.target.value })} placeholder="@账号" /></label>
              <label className="trk-field"><span>商机金额（¥）</span><input className="input mono" type="number" min="0" step="0.01" value={form.deal_value} onChange={(e) => setForm({ ...form, deal_value: e.target.value })} /></label>
              <label className="trk-field"><span>预估预算</span><input className="input" value={form.budget} onChange={(e) => setForm({ ...form, budget: e.target.value })} placeholder="例如：¥ 3,000/月" /></label>
              <label className="trk-field"><span>付款偏好</span><input className="input" value={form.paymentPref} onChange={(e) => setForm({ ...form, paymentPref: e.target.value })} placeholder="收款码、银行卡、转账…" /></label>
              <label className="trk-field"><span>utm_source</span><input className="input mono" value={form.origin_source} onChange={(e) => setForm({ ...form, origin_source: e.target.value })} /></label>
              <label className="trk-field"><span>utm_medium</span><input className="input mono" value={form.origin_medium} onChange={(e) => setForm({ ...form, origin_medium: e.target.value })} /></label>
              <label className="trk-field"><span>活动</span><input className="input" value={form.origin_campaign} onChange={(e) => setForm({ ...form, origin_campaign: e.target.value })} /></label>
              <label className="trk-field span-3"><span>标签（用逗号分隔）</span><input className="input" value={form.tags} onChange={(e) => setForm({ ...form, tags: e.target.value })} /></label>
              <label className="trk-field span-3"><span>痛点 / 主要需求</span><textarea className="textarea" rows={2} value={form.pain} onChange={(e) => setForm({ ...form, pain: e.target.value })} /></label>
              <label className="trk-field span-3"><span>档案摘要</span><textarea className="textarea" rows={2} value={form.summary} onChange={(e) => setForm({ ...form, summary: e.target.value })} /></label>
              <label className="trk-field span-2"><span>已梳理的异议</span><input className="input" value={form.objections} onChange={(e) => setForm({ ...form, objections: e.target.value })} /></label>
              <label className="trk-field"><span>下一步</span><input className="input" value={form.nextStep} onChange={(e) => setForm({ ...form, nextStep: e.target.value })} /></label>
              <label className="trk-field span-3"><span>内部备注</span><textarea className="textarea" rows={3} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></label>
            </div>
          )}
        </section>
          <CamposProprios entidade="cliente" id={c.id} />
        </>
      )}

      {/* === ABA 3: PEDIDOS & DOCUMENTOS A4 === */}
      {tab === 'negocios' && (
        <>
          <CabineCliente clienteId={c.id} parte="negocios" onClienteMudou={() => Promise.all([reload(), load360()])} />
        <div className="cli360-split-2">
          <section className="trk-panel">
            <div className="cli360-section-head">
              <div>
                <h3>订单（{liveOrders.length}）</h3>
                <p>该客户的购买与服务记录。</p>
              </div>
              <button type="button" className="btn" onClick={() => newOrderFor(c.name)}>
                <Plus size={14} /> 新建订单
              </button>
            </div>
            {liveOrders.length === 0 ? (
              <p className="cli-d-muted">暂无订单记录。</p>
            ) : (
              <ul className="cli-d-orders">
                {liveOrders.map((o) => (
                  <li key={o.id}>
                    <span className="cli-d-oico"><ShoppingBag size={14} /></span>
                    <div>
                      <strong>{o.item_name}</strong>
                      <span>{o.quantity}× · {new Date(o.created_at).toLocaleDateString('zh-CN')} · {o.op_stage || '已登记'}</span>
                    </div>
                    <b className="mono">{brl(o.total_amount)}</b>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="trk-panel">
            <div className="cli360-section-head">
              <div>
                <h3>提案、合同与通知（{proposals.length}）</h3>
                <p>与该客户关联的 A4 文档。</p>
              </div>
              {openProposals && (
                <button type="button" className="btn" onClick={openProposals}>
                  <Briefcase size={14} /> 打开提案
                </button>
              )}
            </div>
            {proposals.length === 0 ? (
              <p className="cli-d-muted">尚未生成任何提案、合同或通知。</p>
            ) : (
              <ul className="cli-d-orders">
                {proposals.map((p) => (
                  <li key={p.id}>
                    <span className="cli-d-oico"><FileText size={14} /></span>
                    <div>
                      <strong>{p.title}</strong>
                      <span>
                        {DOC_TYPE_LABEL[p.doc_type || 'proposta'] || 'Documento'} · {PROP_STATUS_LABEL[p.status] || p.status} · {new Date(p.created_at).toLocaleDateString('zh-CN')}
                      </span>
                    </div>
                    <b className="mono">{p.doc_type === 'aviso' && !p.amount ? '通知单' : brl(p.amount)}</b>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
        </>
      )}

      {/* === ABA 4: CONVERSAS & AGENDA === */}
      {tab === 'historico' && (
        <div className="cli360-historico">
          <LinhaDoTempoCliente clienteId={c.id} />
          <details className="cli360-atividade">
            <summary>动态：订单、提案、会议与对话</summary>
            <section className="trk-panel">
              <div className="cli360-section-head">
                <div>
                  <h3>统一时间线</h3>
                  <p>来源、订单、提案、会议与互动按时间顺序排列。</p>
                </div>
              </div>
              <ol className="cli-d-timeline">
                {timeline.map((ev, i) => (
                  <li key={i}>
                    <i />
                    <div>
                      <strong>{ev.label}</strong>
                      {ev.sub && <span>{cleanClientText(ev.sub)}</span>}
                    </div>
                    <time className="mono">
                      <CalendarClock size={11} /> {new Date(ev.at).toLocaleDateString('zh-CN', { day: '2-digit', month: 'short' }).replace('.', '')}
                    </time>
                  </li>
                ))}
              </ol>
            </section>
          </details>
        </div>
      )}

      {tab === 'interacoes' && (
        <div className="cli360-split-2">
          <section className="trk-panel">
            <div className="cli360-section-head">
              <div>
                <h3>最近对话（{messages.length}）</h3>
                <p>已同步的 WhatsApp 近期记录。</p>
              </div>
              <button type="button" className="btn btn-acao" onClick={() => openChat(c.id)}>
                <MessageSquare size={14} /> 打开完整聊天
              </button>
            </div>
            {messages.length === 0 ? (
              <p className="cli-d-muted">该联系人暂无消息记录。</p>
            ) : (
              <div className="cli360-msgs">
                {messages.slice(-15).map((m) => (
                  <div key={m.id} className={`cli360-msg ${m.sender === 'client' ? 'in' : 'out'}`}>
                    <div className="cli360-msg-meta">
                      <strong>{m.sender === 'client' ? cleanName(c.name) : m.agent_name || '团队'}</strong>
                      <span className="mono">{new Date(m.created_at).toLocaleString('zh-CN', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</span>
                    </div>
                    <p>{cleanClientText(m.body)}</p>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="trk-panel">
            <div className="cli360-section-head">
              <div>
                <h3>会议（{meetings.length}）</h3>
                <p>商务日程与已记录会面。</p>
              </div>
            </div>
            {meetings.length === 0 ? (
              <p className="cli-d-muted">该客户暂无已安排的会议。</p>
            ) : (
              <ul className="cli-d-orders">
                {meetings.map((m) => (
                  <li key={m.id}>
                    <span className="cli-d-oico"><Calendar size={14} /></span>
                    <div>
                      <strong>{m.title}</strong>
                      <span>
                        {new Date(m.scheduled_at).toLocaleString('zh-CN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })} · {m.status || '已安排'}
                      </span>
                    </div>
                    {m.meet_url && (
                      <a className="btn btn-quieto" href={m.meet_url} target="_blank" rel="noreferrer">
                        加入 <ExternalLink size={12} />
                      </a>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
