import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { MaisItens, useAosPoucos } from './ui/AosPoucos';
import { BuscaCliente } from './ui/BuscaCliente';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Bell,
  BookTemplate,
  Check,
  CheckCheck,
  Copy,
  Eye,
  FileCheck2,
  Files,
  FileText,
  MessageSquare,
  Plus,
  Printer,
  Search,
  Send,
  Sparkles,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { Contact, ProductItem, ProposalItem } from '../types';
import { RingGauge, SegmentBlocks, SparkCurve } from './BentoWidgets';
import { ProposalA4Editor } from './ProposalA4Editor';
import { DEFAULT_PROPOSAL_MARGINS, type ProposalMarginsCm } from '../lib/proposal-a4';
import { getA4Theme, type A4ThemeId } from '../lib/a4-layout-themes';
import { copyToClipboard } from '../lib/clipboard';
import { PropostaNegocio } from './PropostaNegocio';

type DocType = 'proposta' | 'contrato' | 'aviso';

type DocTemplate = {
  id: string;
  doc_type: DocType;
  name: string;
  description: string;
  header_html: string;
  body_html: string;
  footer_html: string;
  margins?: ProposalMarginsCm;
  theme?: A4ThemeId;
  is_default: number;
  source_filename?: string | null;
  updated_at: string;
};

type Props = {
  proposals: ProposalItem[];
  contacts: Contact[];
  products: ProductItem[];
  whatsappConnected: boolean;
  pixKey?: string;
  refresh: () => Promise<void>;
  openContact: (id: string) => void;
  openWhatsAppSetup?: () => void;
  onExportReport?: () => void;
};

type GenerateDraft = {
  mode: 'ai' | 'manual';
  id?: string;
  doc_type: DocType;
  template_id: string;
  contact_id: string;
  product_id: string;
  title: string;
  amount: string;
  instructions: string;
  content_md: string;
};

const STATUS_LABELS: Record<string, string> = {
  draft: '草稿',
  sent: '已发送',
  accepted: '已接受',
  rejected: '已拒绝',
};

const DOC_TYPE_META: Record<DocType, { label: string; plural: string; icon: React.ReactNode }> = {
  proposta: { label: '提案', plural: '提案', icon: <FileText size={14} /> },
  contrato: { label: '合同', plural: '合同', icon: <FileCheck2 size={14} /> },
  aviso: { label: '通知', plural: '通知', icon: <Bell size={14} /> },
};

const money = (value: number) => Number(value || 0).toLocaleString('zh-CN', { style: 'currency', currency: 'CNY' });
const date = (value: string) => new Date(value).toLocaleDateString('zh-CN', { day: '2-digit', month: 'short', year: 'numeric' });
const initials = (name: string) => {
  const parts = String(name || 'CL').trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] || 'C') + (parts[1]?.[0] || parts[0]?.[1] || 'L')).toUpperCase();
};

export function ProposalsModule({
  proposals,
  contacts,
  products,
  whatsappConnected,
  pixKey,
  refresh,
  openContact,
  openWhatsAppSetup,
  onExportReport,
}: Props) {
  const [section, setSection] = useState<'docs' | 'templates'>('docs');
  const [typeFilter, setTypeFilter] = useState<'all' | DocType>('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [openedId, setOpenedId] = useState<string | null>(null);
  const [aceiteAberto, setAceiteAberto] = useState(false);
  const [previewMode, setPreviewMode] = useState<'a4' | 'document' | 'whatsapp'>('a4');

  // Templates state
  const [templates, setTemplates] = useState<DocTemplate[]>([]);
  const [editingTemplate, setEditingTemplate] = useState<DocTemplate | null>(null);
  const [importDrawer, setImportDrawer] = useState(false);
  const [importForm, setImportForm] = useState<{ doc_type: DocType; name: string; setDefault: boolean; file: File | null }>({
    doc_type: 'proposta',
    name: '',
    setDefault: true,
    file: null,
  });

  // Creation / AI Generation drawer
  const [draft, setDraft] = useState<GenerateDraft | null>(null);
  const [sendId, setSendId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const loadTemplates = useCallback(async () => {
    try {
      const r = await fetch('/api/doc-templates');
      const out = await r.json();
      if (out.ok) setTemplates(out.templates || []);
    } catch {
      // ignore network error
    }
  }, []);

  useEffect(() => {
    loadTemplates();
  }, [loadTemplates]);

  const defaultTemplateIdFor = useCallback(
    (dt: DocType) => templates.find((t) => t.doc_type === dt && t.is_default)?.id || templates.find((t) => t.doc_type === dt)?.id || '',
    [templates]
  );

  const openNewDraft = (doc_type: DocType = 'proposta', mode: 'ai' | 'manual' = 'ai') => {
    setError('');
    setDraft({
      mode,
      doc_type,
      template_id: defaultTemplateIdFor(doc_type),
      contact_id: '',
      product_id: '',
      title: '',
      amount: doc_type === 'aviso' ? '0' : '',
      instructions: '',
      content_md: '',
    });
  };

  const shown = useMemo(
    () =>
      proposals.filter((p) => {
        const dt: DocType = p.doc_type || 'proposta';
        if (typeFilter !== 'all' && dt !== typeFilter) return false;
        if (statusFilter !== 'all' && p.status !== statusFilter) return false;
        const q = search.trim().toLocaleLowerCase('zh-CN');
        return !q || `${p.title} ${p.contact_name || ''} ${p.content_md}`.toLocaleLowerCase('zh-CN').includes(q);
      }),
    [proposals, typeFilter, statusFilter, search]
  );
  const paginaDocs = useAosPoucos(shown, 60, [typeFilter, statusFilter, search]);

  const shownTemplates = useMemo(
    () => templates.filter((t) => (typeFilter === 'all' ? true : t.doc_type === typeFilter)),
    [templates, typeFilter]
  );

  const opened = proposals.find((p) => p.id === openedId) || null;
  const sendProposal = proposals.find((p) => p.id === sendId) || null;
  const contact = contacts.find((c) => c.id === opened?.contact_id);

  const totals = useMemo(() => {
    const byType = {
      proposta: proposals.filter((p) => (p.doc_type || 'proposta') === 'proposta').length,
      contrato: proposals.filter((p) => p.doc_type === 'contrato').length,
      aviso: proposals.filter((p) => p.doc_type === 'aviso').length,
    };
    const draftCount = proposals.filter((p) => p.status === 'draft').length;
    const sentCount = proposals.filter((p) => p.status === 'sent').length;
    const acceptedCount = proposals.filter((p) => p.status === 'accepted').length;
    const rejectedCount = proposals.filter((p) => p.status === 'rejected').length;
    const openAmount = proposals.filter((p) => ['draft', 'sent'].includes(p.status)).reduce((s, p) => s + Number(p.amount || 0), 0);
    const acceptedAmount = proposals.filter((p) => p.status === 'accepted').reduce((s, p) => s + Number(p.amount || 0), 0);
    const closedTotal = acceptedCount + rejectedCount;
    const winRate = closedTotal > 0 ? Math.round((acceptedCount / closedTotal) * 100) : null;
    const avgTicket = proposals.length > 0 ? proposals.reduce((s, p) => s + Number(p.amount || 0), 0) / proposals.length : 0;
    return { all: proposals.length, byType, draft: draftCount, sent: sentCount, accepted: acceptedCount, rejected: rejectedCount, closedTotal, openAmount, acceptedAmount, winRate, avgTicket };
  }, [proposals]);

  // --- AI Generation using CRM data + selected Template ---
  const submitDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft || busy) return;
    setBusy(true); setError('');
    try {
      if (draft.mode === 'ai' && !draft.id) {
        const response = await fetch('/api/documents/generate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contact_id: draft.contact_id,
            doc_type: draft.doc_type,
            template_id: draft.template_id || undefined,
            product_id: draft.product_id || undefined,
            title: draft.title || undefined,
            amount: draft.amount !== '' ? Number(draft.amount) : undefined,
            instructions: draft.instructions || undefined,
          }),
        });
        const out = await response.json();
        if (!response.ok || !out.ok) throw new Error(out.error || '生成文档失败。');
        setOpenedId(out.proposal.id);
        setPreviewMode('a4');
        setSection('docs');
        setDraft(null);
        await refresh();
        return;
      }

      const editing = Boolean(draft.id);
      const response = await fetch(editing ? `/api/proposals/${draft.id}` : '/api/proposals', {
        method: editing ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          doc_type: draft.doc_type,
          contact_id: draft.contact_id,
          product_id: draft.product_id || null,
          title: draft.title,
          amount: draft.doc_type === 'aviso' && !draft.amount ? 0 : Number(draft.amount || 0),
          content_md: draft.content_md,
        }),
      });
      const out = await response.json();
      if (!response.ok) throw new Error(out.error || '保存失败。');
      setOpenedId(out.proposal.id);
      setPreviewMode('a4');
      setSection('docs');
      setDraft(null);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存失败。');
    } finally {
      setBusy(false);
    }
  };

  const handleImportFile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!importForm.file || busy) return;
    setBusy(true); setError('');
    try {
      const buf = await importForm.file.arrayBuffer();
      const bytes = new Uint8Array(buf);
      let binary = '';
      for (let i = 0; i < bytes.length; i += 0x8000) {
        binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      }
      const contentBase64 = btoa(binary);
      const r = await fetch('/api/doc-templates/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          filename: importForm.file.name,
          contentBase64,
          doc_type: importForm.doc_type,
          name: importForm.name.trim() || importForm.file.name.replace(/\.[^.]+$/, ''),
          setDefault: importForm.setDefault,
        }),
      });
      const out = await r.json();
      if (!r.ok || !out.ok) throw new Error(out.error || '导入文件失败。');
      setImportDrawer(false);
      setImportForm({ doc_type: 'proposta', name: '', setDefault: true, file: null });
      await loadTemplates();
      setEditingTemplate(out.template);
    } catch (err) {
      setError(err instanceof Error ? err.message : '导入模板失败。');
    } finally {
      setBusy(false);
    }
  };

  const createBlankTemplate = async (doc_type: DocType) => {
    setBusy(true); setError('');
    try {
      const r = await fetch('/api/doc-templates', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          doc_type,
          name: `新模板 · ${DOC_TYPE_META[doc_type].label}`,
          description: '在 A4 编辑器中自定义的模板。',
          body_html: `<h2>{{proposta.titulo}}</h2><p>收件人：<strong>{{cliente.nome}}</strong></p><div>{{ia.escopo}}</div>`,
          is_default: false,
        }),
      });
      const out = await r.json();
      if (!r.ok || !out.ok) throw new Error(out.error || '创建模板失败。');
      await loadTemplates();
      setEditingTemplate(out.template);
    } catch (err) {
      setError(err instanceof Error ? err.message : '创建模板失败。');
    } finally {
      setBusy(false);
    }
  };

  const setDefaultTemplate = async (id: string) => {
    await fetch(`/api/doc-templates/${id}/set-default`, { method: 'POST' });
    await loadTemplates();
  };

  const deleteTemplate = async (id: string) => {
    if (confirmDeleteId !== id) {
      setConfirmDeleteId(id);
      return;
    }
    await fetch(`/api/doc-templates/${id}`, { method: 'DELETE' });
    setConfirmDeleteId(null);
    await loadTemplates();
  };

  const changeStatus = async (next: 'accepted' | 'rejected' | 'draft') => {
    if (!opened || busy) return;
    setBusy(true); setError('');
    try {
      const response = await fetch(`/api/proposals/${opened.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: next }),
      });
      const out = await response.json();
      if (!response.ok) throw new Error(out.error || '无法更改状态。');
      await refresh();
    } catch (err) { setError(err instanceof Error ? err.message : '更新失败。'); }
    finally { setBusy(false); }
  };

  const send = async () => {
    if (!sendProposal || busy) return;
    setBusy(true); setError('');
    try {
      const response = await fetch(`/api/proposals/${sendProposal.id}/send`, { method: 'POST' });
      const out = await response.json();
      if (!response.ok) throw new Error(out.error || '发送失败。');
      setSendId(null);
      await refresh();
    } catch (err) { setError(err instanceof Error ? err.message : '发送失败。'); }
    finally { setBusy(false); }
  };

  const startEdit = (item: ProposalItem) => {
    if (item.status !== 'draft') return;
    setDraft({
      mode: 'manual',
      id: item.id,
      doc_type: item.doc_type || 'proposta',
      template_id: item.template_id || '',
      contact_id: item.contact_id,
      product_id: item.product_id || '',
      title: item.title,
      amount: String(item.amount),
      instructions: '',
      content_md: item.content_md,
    });
  };

  const duplicate = async (item: ProposalItem) => {
    if (busy) return;
    setBusy(true); setError('');
    try {
      const response = await fetch(`/api/proposals/${item.id}/duplicate`, { method: 'POST' });
      const out = await response.json();
      if (!response.ok) throw new Error(out.error || '复制失败。');
      setOpenedId(out.proposal.id);
      await refresh();
    } catch (err) { setError(err instanceof Error ? err.message : '复制失败。'); }
    finally { setBusy(false); }
  };

  const remove = async (item: ProposalItem) => {
    if (busy) return;
    if (confirmDeleteId !== item.id) {
      setConfirmDeleteId(item.id);
      return;
    }
    setBusy(true); setError('');
    try {
      const response = await fetch(`/api/proposals/${item.id}`, { method: 'DELETE' });
      const out = await response.json();
      if (!response.ok) throw new Error(out.error || '删除失败。');
      setConfirmDeleteId(null);
      if (openedId === item.id) setOpenedId(null);
      await refresh();
    } catch (err) { setError(err instanceof Error ? err.message : '删除失败。'); }
    finally { setBusy(false); }
  };

  const copyContent = async (text: string) => {
    if (await copyToClipboard(text)) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } else {
      setError('复制失败。');
    }
  };

  // ============================================================================
  // ESTÚDIO DE EDIÇÃO DE MODELO (GUIA A4) — Full-Width
  // ============================================================================
  if (editingTemplate) {
    const fakeProp: ProposalItem = {
      id: editingTemplate.id,
      contact_id: contacts[0]?.id || '',
      contact_name: contacts[0]?.name || '示例客户',
      doc_type: editingTemplate.doc_type,
      title: editingTemplate.name,
      amount: 1990,
      content_md: '',
      a4_json: JSON.stringify({
        cabecalho: editingTemplate.header_html,
        corpo: editingTemplate.body_html,
        rodape: editingTemplate.footer_html,
        margens: editingTemplate.margins || DEFAULT_PROPOSAL_MARGINS,
        theme: editingTemplate.theme || 'executivo',
      }),
      status: 'draft',
      created_at: editingTemplate.updated_at,
    };

    return (
      <div className="miolo proposal-studio-page">
        <div className="proposal-studio-bar">
          <div className="proposal-studio-left">
            <button type="button" className="btn" onClick={() => setEditingTemplate(null)}>
              <ArrowLeft size={15} /> 返回模板
            </button>
            <div className="proposal-studio-title">
              <div className="proposal-detail-badges">
                <span className={`doc-type-badge ${editingTemplate.doc_type}`}>
                  {DOC_TYPE_META[editingTemplate.doc_type].icon} 模板 · {DOC_TYPE_META[editingTemplate.doc_type].label}
                </span>
                {editingTemplate.is_default ? <span className="selo selo-ok"><Star size={11} /> AI 默认模板</span> : null}
              </div>
              <h2>{editingTemplate.name}</h2>
              <p>编辑页眉、正文、页脚和变量。AI 会使用此结构在数秒内生成文档。</p>
            </div>
          </div>
          <div className="proposal-studio-right">
            {!editingTemplate.is_default && (
              <button
                type="button"
                className="btn"
                onClick={async () => {
                  await setDefaultTemplate(editingTemplate.id);
                  setEditingTemplate((prev) => (prev ? { ...prev, is_default: 1 } : prev));
                }}
              >
                <Star size={14} /> 设为默认
              </button>
            )}
          </div>
        </div>

        <ProposalA4Editor
          proposal={fakeProp}
          contact={contacts[0]}
          pixKey={pixKey}
          templateMode
          onSaveTemplate={async (payload) => {
            const r = await fetch(`/api/doc-templates/${editingTemplate.id}`, {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(payload),
            });
            const out = await r.json();
            if (out.ok) {
              setEditingTemplate(out.template);
              await loadTemplates();
            }
          }}
        />
      </div>
    );
  }

  // ============================================================================
  // ESTÚDIO DE DOCUMENTO GERADO — Full-Width (ZERO dupla sidebar!)
  // ============================================================================
  if (opened) {
    const dt: DocType = opened.doc_type || 'proposta';
    const stageStep = opened.status === 'draft' ? 1 : opened.status === 'sent' ? 2 : 3;

    return (
      <div className="miolo proposal-studio-page">
        <div className="proposal-studio-bar">
          <div className="proposal-studio-left">
            <button type="button" className="btn" onClick={() => setOpenedId(null)}>
              <ArrowLeft size={15} /> 返回
            </button>
            <div className="proposal-studio-title">
              <div className="proposal-detail-badges">
                <span className={`doc-type-badge ${dt}`}>{DOC_TYPE_META[dt].icon} {DOC_TYPE_META[dt].label}</span>
                <span className={`proposal-status ${opened.status}`}>{STATUS_LABELS[opened.status] || opened.status}</span>
                {dt !== 'aviso' && <strong className="mono proposal-studio-amount">{money(opened.amount)}</strong>}
              </div>
              <h2>{opened.title}</h2>
              <p>
                致{' '}
                <button type="button" className="proposal-inline-link" onClick={() => openContact(opened.contact_id)}>
                  {contact?.name || opened.contact_name || '客户'} <ArrowRight size={12} />
                </button>
                {contact?.phone && <span className="mono"> · {contact.phone}</span>}
                <span> · {date(opened.created_at)}</span>
              </p>
            </div>
          </div>

          <div className="proposal-studio-right">
            <div className="proposal-view-toggle" role="tablist" aria-label="预览模式">
              <button type="button" role="tab" aria-selected={previewMode === 'a4'} className={previewMode === 'a4' ? 'active' : ''} onClick={() => setPreviewMode('a4')}>
                <FileText size={14} /> A4 纸张
              </button>
              <button type="button" role="tab" aria-selected={previewMode === 'document'} className={previewMode === 'document' ? 'active' : ''} onClick={() => setPreviewMode('document')}>
                <Eye size={14} /> 文本
              </button>
              <button type="button" role="tab" aria-selected={previewMode === 'whatsapp'} className={previewMode === 'whatsapp' ? 'active' : ''} onClick={() => setPreviewMode('whatsapp')}>
                <MessageSquare size={14} /> WhatsApp
              </button>
            </div>

            {opened.status === 'draft' && (
              <button type="button" className="btn btn-acao" disabled={!whatsappConnected} title={whatsappConnected ? '' : '发送前请先连接 WhatsApp'} onClick={() => setSendId(opened.id)}>
                <Send size={15} /> 发送
              </button>
            )}
            {opened.status === 'draft' && <button type="button" className="btn" onClick={() => startEdit(opened)}>编辑</button>}
            {opened.status === 'sent' && (
              <>
                <button type="button" className="btn btn-acao" disabled={busy} onClick={() => (dt === 'aviso' ? changeStatus('accepted') : setAceiteAberto(true))}><Check size={15} /> 已接受</button>
                <button type="button" className="btn" disabled={busy} onClick={() => changeStatus('rejected')}>已拒绝</button>
              </>
            )}
            {opened.status === 'rejected' && (
              <button type="button" className="btn" disabled={busy} onClick={() => changeStatus('draft')}>重新打开</button>
            )}
            <button type="button" className="btn" onClick={() => copyContent(opened.content_md)}>
              {copied ? <><Check size={14} /> 已复制</> : <><Copy size={14} /> 复制</>}
            </button>
            <button type="button" className="btn" disabled={busy} onClick={() => duplicate(opened)} title="复制">
              <Files size={14} />
            </button>
            {(opened.status === 'draft' || opened.status === 'rejected') && (
              <button type="button" className={`btn ${confirmDeleteId === opened.id ? 'btn-perigo' : ''}`} disabled={busy} onClick={() => remove(opened)} title="删除">
                <Trash2 size={14} /> {confirmDeleteId === opened.id ? '确认' : ''}
              </button>
            )}
          </div>
        </div>

        {error && <p className="proposal-error" role="alert">{error}</p>}

        {opened.status === 'draft' && !whatsappConnected && (
          <p className="proposal-connect-note">
            WhatsApp 未连接。你仍可正常编辑 A4 纸张并下载 PDF；连接后可直接发送到对话中。
            {openWhatsAppSetup && (
              <> <button type="button" className="proposal-inline-link" onClick={openWhatsAppSetup}>立即连接 →</button></>
            )}
          </p>
        )}

        <ol className="proposal-stepper" aria-label="进度">
          <li className={stageStep >= 1 ? 'done' : ''}><span>1</span> 草稿</li>
          <li className={stageStep >= 2 ? 'done' : ''}><span>2</span> 已通过 WhatsApp 发送</li>
          <li className={opened.status === 'accepted' ? 'done ok' : opened.status === 'rejected' ? 'done err' : ''}>
            <span>3</span> {opened.status === 'rejected' ? '已拒绝' : '已完成 / 已接受'}
          </li>
        </ol>

        {dt !== 'aviso' && (
          <PropostaNegocio
            key={opened.id}
            propostaId={opened.id}
            status={opened.status}
            products={products}
            aceiteAberto={aceiteAberto}
            abrirAceite={() => setAceiteAberto(true)}
            fecharAceite={() => setAceiteAberto(false)}
            onMudou={refresh}
          />
        )}

        {previewMode === 'a4' ? (
          <ProposalA4Editor proposal={opened} contact={contact} pixKey={pixKey} />
        ) : previewMode === 'document' ? (
          <div className="proposal-document">
            <div className="proposal-document-label">
              <FileText size={15} /> {DOC_TYPE_META[dt].label.toUpperCase()} · {opened.title.toUpperCase()}
            </div>
            <pre>{opened.content_md}</pre>
          </div>
        ) : (
          <div className="proposal-wa-stage">
            <div className="proposal-wa-bubble">
              <div className="proposal-wa-sender">你 → {contact?.name || opened.contact_name || '客户'}</div>
              <pre>{opened.content_md}</pre>
              <div className="proposal-wa-foot">
                <span>{dt === 'aviso' ? '通知' : money(opened.amount)}</span>
                <CheckCheck size={14} />
              </div>
            </div>
          </div>
        )}

        {draft && renderDraftDrawer()}
        {sendProposal && renderSendModal()}
      </div>
    );
  }

  function renderDraftDrawer() {
    if (!draft) return null;
    const typeTemplates = templates.filter((t) => t.doc_type === draft.doc_type);
    return (
      <div className="proposal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) setDraft(null); }}>
        <form className="proposal-drawer" onSubmit={submitDraft}>
          <div className="proposal-drawer-head">
            <div>
              <p className="proposal-kicker">基于模板 + CRM 的生成器</p>
              <h3>{draft.id ? '编辑草稿' : '生成文档'}</h3>
            </div>
            <button type="button" aria-label="关闭" onClick={() => setDraft(null)}><X size={20} /></button>
          </div>

          {!draft.id && (
            <div className="doc-mode-toggle" role="tablist">
              <button type="button" className={draft.mode === 'ai' ? 'active' : ''} onClick={() => setDraft({ ...draft, mode: 'ai' })}>
                <Sparkles size={14} /> 使用 AI + 模板生成
              </button>
              <button type="button" className={draft.mode === 'manual' ? 'active' : ''} onClick={() => setDraft({ ...draft, mode: 'manual' })}>
                <FileText size={14} /> 手动编写
              </button>
            </div>
          )}

          {/* Seletor de tipo: Proposta | Contrato | Aviso */}
          <div className="doc-type-picker" role="radiogroup" aria-label="文档类型">
            {(['proposta', 'contrato', 'aviso'] as DocType[]).map((t) => (
              <button
                key={t}
                type="button"
                className={draft.doc_type === t ? 'active' : ''}
                onClick={() =>
                  setDraft((prev) =>
                    prev
                      ? { ...prev, doc_type: t, template_id: defaultTemplateIdFor(t), amount: t === 'aviso' ? '0' : prev.amount }
                      : prev
                  )
                }
              >
                {DOC_TYPE_META[t].icon} {DOC_TYPE_META[t].label}
              </button>
            ))}
          </div>

          <div className="proposal-fields">
            <label>
              CRM 客户（会带入档案、对话、订单和 WhatsApp）
              <BuscaCliente
                required
                disabled={Boolean(draft.id)}
                clientes={contacts}
                valor={draft.contact_id}
                onChange={(id) => setDraft({ ...draft, contact_id: id })}
                detalhe={(c) => [c.stage, (c as Contact).deal_value ? money((c as Contact).deal_value) : ''].filter(Boolean).join(' · ')}
              />
            </label>

            {draft.mode === 'ai' && !draft.id && (
              <label>
                模板（A4 版式）
                <select value={draft.template_id} onChange={(e) => setDraft({ ...draft, template_id: e.target.value })}>
                  {typeTemplates.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} {t.is_default ? '★ 默认' : ''}
                    </option>
                  ))}
                </select>
              </label>
            )}

            {draft.doc_type !== 'aviso' && (
              <label>
                商品或服务（可选）
                <select
                  value={draft.product_id}
                  onChange={(e) => {
                    const p = products.find((x) => x.id === e.target.value);
                    setDraft({
                      ...draft,
                      product_id: e.target.value,
                      title: draft.title || (p ? `${DOC_TYPE_META[draft.doc_type].label} · ${p.name}` : ''),
                      amount: p ? String(p.price) : draft.amount,
                    });
                  }}
                >
                  <option value="">使用客户数据 / 定制</option>
                  {products.map((p) => <option key={p.id} value={p.id}>{p.name} · {money(p.price)}</option>)}
                </select>
              </label>
            )}

            <div className="sys-form-grid">
              <label className={draft.doc_type === 'aviso' ? 'span-2' : ''}>
                标题 {draft.mode === 'ai' ? '（可选）' : ''}
                <input
                  required={draft.mode === 'manual'}
                  maxLength={200}
                  value={draft.title}
                  onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                  placeholder={draft.mode === 'ai' ? '根据客户和商品自动生成' : '例如：服务合同'}
                />
              </label>
              {draft.doc_type !== 'aviso' && (
                <label>
                  金额（¥） {draft.mode === 'ai' ? '（自动）' : ''}
                  <input
                    required={draft.mode === 'manual'}
                    type="number"
                    min="0"
                    step="0.01"
                    className="mono"
                    value={draft.amount}
                    onChange={(e) => setDraft({ ...draft, amount: e.target.value })}
                    placeholder="自动取自 CRM"
                  />
                </label>
              )}
            </div>

            {draft.mode === 'ai' && !draft.id ? (
              <label>
                给 AI 的额外指示（可选）
                <textarea
                  rows={4}
                  value={draft.instructions}
                  onChange={(e) => setDraft({ ...draft, instructions: e.target.value })}
                  placeholder="例如：Pix 付款享 10% 折扣、10 天内交付，或强调 24 小时服务。"
                />
              </label>
            ) : (
              <label>
                文档内容
                <textarea required rows={9} maxLength={20000} value={draft.content_md} onChange={(e) => setDraft({ ...draft, content_md: e.target.value })} />
              </label>
            )}
          </div>

          {error && <p className="proposal-error" role="alert">{error}</p>}
          <div className="proposal-drawer-actions">
            <button type="button" className="btn" onClick={() => setDraft(null)}>取消</button>
            <button type="submit" className="btn btn-acao" disabled={busy}>
              {draft.mode === 'ai' && !draft.id ? (
                <><Sparkles size={15} /> {busy ? '正在结合 CRM 生成…' : '立即生成 A4 纸张'}</>
              ) : (
                busy ? '保存中…' : '保存并打开 A4 纸张'
              )}
            </button>
          </div>
        </form>
      </div>
    );
  }

  function renderImportDrawer() {
    if (!importDrawer) return null;
    return (
      <div className="proposal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) setImportDrawer(false); }}>
        <form className="proposal-drawer" onSubmit={handleImportFile}>
          <div className="proposal-drawer-head">
            <div>
              <p className="proposal-kicker">导入版式</p>
              <h3>导入模板（.docx、.html、.txt）</h3>
            </div>
            <button type="button" aria-label="关闭" onClick={() => setImportDrawer(false)}><X size={20} /></button>
          </div>

          <div className="doc-type-picker" role="radiogroup" aria-label="模板类型">
            {(['proposta', 'contrato', 'aviso'] as DocType[]).map((t) => (
              <button key={t} type="button" className={importForm.doc_type === t ? 'active' : ''} onClick={() => setImportForm((p) => ({ ...p, doc_type: t }))}>
                {DOC_TYPE_META[t].icon} {DOC_TYPE_META[t].label}
              </button>
            ))}
          </div>

          <div className="proposal-fields">
            <label>
              模板文件（Word .docx、.html、.md 或 .txt）
              <input
                type="file"
                required
                accept=".docx,.html,.htm,.txt,.md"
                onChange={(e) => {
                  const file = e.target.files?.[0] || null;
                  setImportForm((p) => ({
                    ...p,
                    file,
                    name: p.name || (file ? file.name.replace(/\.[^.]+$/, '') : ''),
                  }));
                }}
              />
            </label>
            <label>
              模板名称
              <input required value={importForm.name} onChange={(e) => setImportForm((p) => ({ ...p, name: e.target.value }))} placeholder="例如：代理商标准合同" />
            </label>
            <label className="sys-check-field">
              <input type="checkbox" checked={importForm.setDefault} onChange={(e) => setImportForm((p) => ({ ...p, setDefault: e.target.checked }))} />
              <span>设为 AI 默认模板（用于{DOC_TYPE_META[importForm.doc_type].plural}）</span>
            </label>
          </div>

          {error && <p className="proposal-error" role="alert">{error}</p>}
          <div className="proposal-drawer-actions">
            <button type="button" className="btn" onClick={() => setImportDrawer(false)}>取消</button>
            <button type="submit" className="btn btn-acao" disabled={!importForm.file || busy}>
              <Upload size={15} /> {busy ? '导入中…' : '导入并编辑 A4'}
            </button>
          </div>
        </form>
      </div>
    );
  }

  function renderSendModal() {
    if (!sendProposal) return null;
    return (
      <div className="proposal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) setSendId(null); }}>
        <div className="proposal-send-confirm" role="dialog" aria-modal="true" aria-labelledby="proposal-send-title">
          <h3 id="proposal-send-title">通过 WhatsApp 发送此文档？</h3>
          <p>发送给 {contacts.find((c) => c.id === sendProposal.contact_id)?.name || sendProposal.contact_name} · {money(sendProposal.amount)}</p>
          <pre>{sendProposal.content_md}</pre>
          {error && <p className="proposal-error" role="alert">{error}</p>}
          <div className="proposal-drawer-actions">
            <button type="button" className="btn" onClick={() => setSendId(null)}>返回</button>
            <button type="button" className="btn btn-acao" disabled={busy} onClick={send}>
              <Send size={15} /> {busy ? '发送中…' : '确认发送'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ============================================================================
  // TELA PRINCIPAL FULL-WIDTH: DOCUMENTOS | MODELOS (GUIAS)
  // ============================================================================
  return (
    <div className="miolo proposal-module">
      <div className="bento-grid-4">
        <article className="bento-card bento-dark-accent">
          <div className="bento-head">
            <div>
              <div className="bento-title">未结金额</div>
              <div className="bento-sub">活跃的提案与合同</div>
            </div>
            <span className="selo selo-ok">{totals.draft + totals.sent} 个进行中</span>
          </div>
          <div className="bento-big">{money(totals.openAmount)}</div>
          <div className="bento-meta-row">
            <span className="bento-meta-k">平均客单价</span>
            <span className="bento-meta-v mono">{totals.all > 0 ? money(totals.avgTicket) : '—'}</span>
          </div>
        </article>

        <article className="bento-card">
          <div className="bento-head">
            <div>
              <div className="bento-title">接受率</div>
              <div className="bento-sub">商务成交</div>
            </div>
            <span className="bento-arrow" onClick={() => { setSection('docs'); setStatusFilter('accepted'); }} title="筛选已接受">
              <ArrowUpRight size={15} />
            </span>
          </div>
          <div className="bento-main-row">
            <div>
              <div className="bento-big">{totals.accepted}</div>
              <div className="bento-sub">已接受 {money(totals.acceptedAmount)}</div>
            </div>
            <RingGauge percent={totals.winRate ?? 0} label={totals.winRate !== null ? `${totals.winRate}%` : '—'} color="var(--ok)" />
          </div>
          <div className="bento-meta-row">
            <span className="bento-meta-k">已拒绝</span>
            <span className="bento-meta-v">{totals.rejected}</span>
          </div>
        </article>

        <article className="bento-card sys-bento-click" onClick={() => setSection('templates')}>
          <div className="bento-head">
            <div>
              <div className="bento-title">模板（A4 版式）</div>
              <div className="bento-sub">AI 基础 + .docx 导入</div>
            </div>
            <span className="bento-arrow"><ArrowUpRight size={15} /></span>
          </div>
          <div className="bento-big">{templates.length} <span className="proposal-big-unit">模板</span></div>
          <SegmentBlocks filled={Math.min(5, templates.length)} total={5} color="var(--azul-eletrico)" />
          <div className="bento-meta-row">
            <span className="bento-meta-k">当前默认</span>
            <span className="bento-meta-v">{templates.filter((t) => t.is_default).length}/3 类</span>
          </div>
        </article>

        <article className="bento-card proposal-cta-card sys-bento-click" onClick={() => openNewDraft('proposta', 'ai')}>
          <div className="bento-head">
            <div>
              <div className="bento-title">使用 AI 生成</div>
              <div className="bento-sub">带入 CRM 全部数据 + 你的模板</div>
            </div>
            <span className="bento-arrow"><Sparkles size={16} /></span>
          </div>
          <div className="bento-big">创建 A4</div>
          <div className="bento-meta-row">
            <span className="bento-meta-k">提案 · 合同 · 通知</span>
            <span className="bento-meta-v">{contacts.length} 位客户</span>
          </div>
        </article>
      </div>

      {/* Sub-abas: Documentos vs Modelos (Guias) + filtro de tipo */}
      <div className="toolbar-linha proposal-toolbar">
        <div className="proposal-toolbar-left">
          <div className="segmentado" role="tablist" aria-label="区域">
            <button type="button" role="tab" aria-selected={section === 'docs'} className={section === 'docs' ? 'active' : ''} onClick={() => setSection('docs')}>
              文档 <span className="proposal-tab-n">{totals.all}</span>
            </button>
            <button type="button" role="tab" aria-selected={section === 'templates'} className={section === 'templates' ? 'active' : ''} onClick={() => setSection('templates')}>
              模板（版式） <span className="proposal-tab-n">{templates.length}</span>
            </button>
          </div>

          <div className="segmentado" role="tablist" aria-label="类型">
            <button type="button" role="tab" aria-selected={typeFilter === 'all'} className={typeFilter === 'all' ? 'active' : ''} onClick={() => setTypeFilter('all')}>全部</button>
            <button type="button" role="tab" aria-selected={typeFilter === 'proposta'} className={typeFilter === 'proposta' ? 'active' : ''} onClick={() => setTypeFilter('proposta')}>提案</button>
            <button type="button" role="tab" aria-selected={typeFilter === 'contrato'} className={typeFilter === 'contrato' ? 'active' : ''} onClick={() => setTypeFilter('contrato')}>合同</button>
            <button type="button" role="tab" aria-selected={typeFilter === 'aviso'} className={typeFilter === 'aviso' ? 'active' : ''} onClick={() => setTypeFilter('aviso')}>通知</button>
          </div>
        </div>

        <div className="proposal-toolbar-right">
          {section === 'docs' ? (
            <>
              <select className="proposal-status-select" aria-label="按状态筛选" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                <option value="all">全部状态</option>
                <option value="draft">草稿（{totals.draft}）</option>
                <option value="sent">已发送（{totals.sent}）</option>
                <option value="accepted">已接受（{totals.accepted}）</option>
                <option value="rejected">已拒绝（{totals.rejected}）</option>
              </select>
              <label className="proposal-search">
                <Search size={15} />
                <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="搜索标题或客户" />
              </label>
              {onExportReport && (
                <button type="button" className="btn" onClick={onExportReport}>
                  <Printer size={15} /> PDF 报告
                </button>
              )}
              <button type="button" className="btn btn-acao" onClick={() => openNewDraft(typeFilter === 'all' ? 'proposta' : typeFilter, 'ai')}>
                <Sparkles size={15} /> Gerar com IA
              </button>
            </>
          ) : (
            <>
              <button type="button" className="btn" onClick={() => { setError(''); setImportDrawer(true); }}>
                <Upload size={15} /> 导入 .docx / HTML
              </button>
              <button type="button" className="btn btn-acao" onClick={() => createBlankTemplate(typeFilter === 'all' ? 'proposta' : typeFilter)}>
                <Plus size={15} /> 新建模板
              </button>
            </>
          )}
        </div>
      </div>

      {error && <p className="proposal-error" role="alert">{error}</p>}

      {/* === VISÃO 1: DOCUMENTOS GERADOS === */}
      {section === 'docs' && (
        <section className="proposal-table-card">
          {shown.length > 0 ? (
            <div className="proposal-table">
              {paginaDocs.itens.map((p) => {
                const dt: DocType = p.doc_type || 'proposta';
                return (
                  <div key={p.id} className="proposal-table-row" onClick={() => { setOpenedId(p.id); setPreviewMode('a4'); }}>
                    <span className="proposal-row-avatar">{initials(p.contact_name || 'CL')}</span>
                    <div className="proposal-table-info">
                      <div className="proposal-table-top">
                        <span className={`doc-type-badge ${dt}`}>{DOC_TYPE_META[dt].icon} {DOC_TYPE_META[dt].label}</span>
                        <strong>{p.title}</strong>
                      </div>
                      <span className="proposal-row-meta">{p.contact_name || '客户'} · {date(p.created_at)}</span>
                    </div>
                    <span className={`proposal-status ${p.status}`}>{STATUS_LABELS[p.status] || p.status}</span>
                    <strong className="proposal-table-amount mono">{dt === 'aviso' && !p.amount ? '通知' : money(p.amount)}</strong>
                    <div className="proposal-table-actions" onClick={(e) => e.stopPropagation()}>
                      <button type="button" className="btn" onClick={() => { setOpenedId(p.id); setPreviewMode('a4'); }}>
                        <FileText size={14} /> 打开 A4
                      </button>
                      <button type="button" className="btn" onClick={() => duplicate(p)} title="复制"><Files size={14} /></button>
                      {(p.status === 'draft' || p.status === 'rejected') && (
                        <button type="button" className={`btn ${confirmDeleteId === p.id ? 'btn-perigo' : ''}`} onClick={() => remove(p)} title="删除"><Trash2 size={14} /></button>
                      )}
                    </div>
                  </div>
                );
              })}
              <MaisItens resta={paginaDocs.resta} total={paginaDocs.total} passo={paginaDocs.passo} onMais={paginaDocs.mais} />
            </div>
          ) : (
            <div className="proposal-empty-full">
              <span className="proposal-empty-ico lg"><Sparkles size={26} /></span>
              <h3>数秒内生成提案、合同和通知</h3>
              <p>AI 会从 CRM 中提取客户的真实数据（档案、对话、商品和 Pix），自动填充你的 A4 模板。</p>
              <div className="proposal-empty-ctas">
                <button type="button" className="btn btn-acao" onClick={() => openNewDraft('proposta', 'ai')}><FileText size={15} /> 生成提案</button>
                <button type="button" className="btn" onClick={() => openNewDraft('contrato', 'ai')}><FileCheck2 size={15} /> 生成合同</button>
                <button type="button" className="btn" onClick={() => openNewDraft('aviso', 'ai')}><Bell size={15} /> 生成通知</button>
                <button type="button" className="btn" onClick={() => setSection('templates')}><BookTemplate size={15} /> 查看 / 导入模板</button>
              </div>
            </div>
          )}
        </section>
      )}

      {/* === VISÃO 2: MODELOS (GUIAS A4) — Importar .docx / Editar / Definir Padrão === */}
      {section === 'templates' && (
        <div className="tpl-grid">
          {shownTemplates.map((tpl) => {
            const tplTheme = getA4Theme(tpl.theme);
            return (
              <article key={tpl.id} className={`tpl-card ${tpl.is_default ? 'default' : ''}`}>
                <div className="tpl-card-head">
                  <span className={`doc-type-badge ${tpl.doc_type}`}>
                    {DOC_TYPE_META[tpl.doc_type].icon} {DOC_TYPE_META[tpl.doc_type].label}
                  </span>
                  {tpl.is_default ? (
                    <span className="selo selo-ok"><Star size={11} /> AI 默认</span>
                  ) : (
                    <button type="button" className="sys-inline-btn" onClick={() => setDefaultTemplate(tpl.id)}>
                      设为默认
                    </button>
                  )}
                </div>

                {/* Miniatura visual estilo PowerPoint do layout A4 */}
                <button
                  type="button"
                  className="a4-mini-preview"
                  onClick={() => setEditingTemplate(tpl)}
                  title="点击在 A4 编辑器中打开并更换主题"
                >
                  <div className="a4-mini-sheet" style={{ background: tplTheme.swatchBg }}>
                    {tplTheme.sideBarColor && <span className="a4-thumb-side" style={{ background: tplTheme.sideBarColor }} />}
                    <div className="a4-mini-banner" style={{ background: tplTheme.swatchHeader, borderBottomColor: tplTheme.swatchAccent }}>
                      <span className="a4-mini-kicker" style={{ background: tplTheme.swatchAccent }} />
                      <span className="a4-mini-title" style={{ background: tplTheme.headerColor, opacity: 0.9 }} />
                    </div>
                    <div className="a4-mini-cards">
                      <span style={{ background: tplTheme.cardBg, borderColor: tplTheme.cardBorder }} />
                      <span style={{ background: tplTheme.cardBg, borderColor: tplTheme.cardBorder }} />
                      <span style={{ background: tplTheme.cardBg, borderColor: tplTheme.cardBorder }} />
                    </div>
                    <div className="a4-mini-lines">
                      <span style={{ background: tplTheme.swatchText, width: '68%', opacity: 0.65 }} />
                      <span style={{ background: tplTheme.swatchText, width: '90%', opacity: 0.24 }} />
                      <span style={{ background: tplTheme.swatchText, width: '78%', opacity: 0.24 }} />
                    </div>
                  </div>
                  <span className="a4-mini-theme-pill">主题：{tplTheme.name}</span>
                </button>

                <div className="tpl-card-body">
                  <h3>{tpl.name}</h3>
                  <p>{tpl.description || '可直接使用 CRM 变量自动生成的 A4 模板。'}</p>
                  {tpl.source_filename && <span className="tpl-source mono">文件：{tpl.source_filename}</span>}
                </div>
                <div className="tpl-card-foot">
                  <button type="button" className="btn" onClick={() => setEditingTemplate(tpl)}>
                    <FileText size={14} /> 编辑 A4 纸张
                  </button>
                  <button
                    type="button"
                    className="btn"
                    onClick={() => {
                      setDraft({
                        mode: 'ai',
                        doc_type: tpl.doc_type,
                        template_id: tpl.id,
                        contact_id: '',
                        product_id: '',
                        title: '',
                        amount: tpl.doc_type === 'aviso' ? '0' : '',
                        instructions: '',
                        content_md: '',
                      });
                    }}
                  >
                    <Sparkles size={14} /> 立即使用
                  </button>
                  <button
                    type="button"
                    className={`btn ${confirmDeleteId === tpl.id ? 'btn-perigo' : ''}`}
                    onClick={() => deleteTemplate(tpl.id)}
                    title="删除模板"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {draft && renderDraftDrawer()}
      {importDrawer && renderImportDrawer()}
      {sendProposal && renderSendModal()}
    </div>
  );
}
