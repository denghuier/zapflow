import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, ArrowRight, Check, CreditCard, MessageSquare, QrCode, Rocket, Sparkles, User, X } from 'lucide-react';
import type { BootstrapData } from '../types';
import { RingGauge } from './BentoWidgets';
import { ZapFlowLogo } from './ZapFlowLogo';

type StepId = 'perfil' | 'whatsapp' | 'ia' | 'checkout' | 'pronto';

const STEPS: { id: StepId; label: string; sub: string; icon: React.ReactNode }[] = [
  { id: 'perfil', label: '账号与企业', sub: '管理员与企业资料', icon: <User size={15} /> },
  { id: 'whatsapp', label: 'WhatsApp', sub: '官方（Meta）或二维码', icon: <MessageSquare size={15} /> },
  { id: 'ia', label: 'AI (BYOK)', sub: '服务商与模型', icon: <Sparkles size={15} /> },
  { id: 'checkout', label: '结账 / 收款', sub: '直接收款', icon: <CreditCard size={15} /> },
  { id: 'pronto', label: '完成', sub: '检查清单与后续步骤', icon: <Rocket size={15} /> },
];

const AI_PROVIDERS = [
  { id: 'anthropic', code: 'Cl', name: 'Claude', model: 'claude-sonnet-5-5' },
  { id: 'openai', code: 'AI', name: 'ChatGPT', model: 'gpt-5-mini' },
  { id: 'gemini', code: 'Ge', name: 'Gemini', model: 'gemini-flash-latest' },
  { id: 'grok', code: 'xA', name: 'Grok', model: 'grok-4.3' },
  { id: 'deepseek', code: 'DS', name: 'DeepSeek', model: 'deepseek-chat' },
  { id: 'openrouter', code: 'OR', name: 'OpenRouter', model: 'openai/gpt-5-mini' },
  { id: 'ollama', code: '</>', name: 'Ollama', model: 'llama3.2' },
];

type Props = {
  data: BootstrapData;
  initialStep?: StepId;
  onClose: () => void;
  onFinishTo: (dest: 'dashboard' | 'proposals' | 'agents') => void;
  refreshBootstrap: () => Promise<void>;
  onToast: (msg: string) => void;
};

export function OnboardingWizard({ data, initialStep = 'perfil', onClose, onFinishTo, refreshBootstrap, onToast }: Props) {
  const [step, setStep] = useState<StepId>(initialStep);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const [systemName, setSystemName] = useState('ZapFlow OS');
  const [operatorName, setOperatorName] = useState('');
  const [operatorEmail, setOperatorEmail] = useState('');
  const [defaultNiche, setDefaultNiche] = useState('geral');

  const [aiProvider, setAiProvider] = useState('anthropic');
  const [aiModel, setAiModel] = useState('claude-sonnet-5-5');
  const [aiKey, setAiKey] = useState('');

  const [pixKey, setPixKey] = useState('');
  const [pixName, setPixName] = useState('ZAPFLOW');
  const [pixCity, setPixCity] = useState('SAO PAULO');

  const [checklist, setChecklist] = useState({ whatsapp: false, ia: false, voz: true, checkout: false });

  const loadOnboarding = useCallback(async () => {
    const r = await fetch('/api/system/onboarding');
    const out = await r.json();
    if (out.ok) {
      if (out.config) {
        setSystemName(out.config.systemName || 'ZapFlow OS');
        setOperatorName(out.config.operatorName || '');
        setOperatorEmail(out.config.operatorEmail || '');
        setDefaultNiche(out.config.defaultNiche || 'geral');
      }
      if (out.checklist) setChecklist(out.checklist);
    }
  }, []);

  useEffect(() => {
    loadOnboarding();
  }, [loadOnboarding]);

  const idx = STEPS.findIndex((s) => s.id === step);
  const goNext = () => {
    setError('');
    const next = STEPS[idx + 1];
    if (next) setStep(next.id);
  };

  // Status do WhatsApp ao vivo: enquanto o QR é gerado ou espera a leitura, a tela pergunta de novo
  // sozinha (antes o QR só aparecia com F5, e a pessoa clicava de novo em "Gerar QR Code").
  const [waAoVivo, setWaAoVivo] = useState<Props['data']['whatsapp'] | null>(null);
  const wa = waAoVivo || data.whatsapp;
  const esperandoQr = wa.status === 'connecting' || wa.status === 'qr';
  useEffect(() => {
    if (step !== 'whatsapp' || !esperandoQr) return;
    const t = window.setInterval(async () => {
      try {
        const r = await fetch('/api/whatsapp/status');
        if (!r.ok) return;
        const st = await r.json();
        setWaAoVivo(st);
        if (st.status === 'connected') refreshBootstrap();
      } catch {}
    }, 2500);
    return () => window.clearInterval(t);
  }, [step, esperandoQr, refreshBootstrap]);

  const waReady = checklist.whatsapp || wa.status === 'connected';
  const iaReady = checklist.ia || data.aiConfig.hasKey;
  const pixReady = checklist.checkout || Boolean(data.pixConfig?.key);
  const readyCount = [true, waReady, iaReady, pixReady].filter(Boolean).length;
  const readyPercent = Math.round((readyCount / 4) * 100);

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true); setError('');
    try {
      const r = await fetch('/api/system/config', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ systemName, operatorName, operatorEmail, defaultNiche }),
      });
      const out = await r.json();
      if (!r.ok || !out.ok) throw new Error(out.error || '保存个人资料失败。');
      await loadOnboarding();
      goNext();
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存失败。');
    } finally {
      setBusy(false);
    }
  };

  const saveAi = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true); setError('');
    try {
      const r = await fetch(`/api/system/connections/ia/${aiProvider}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fields: { chave: aiKey, modelo: aiModel }, activate: true }),
      });
      const out = await r.json();
      if (!r.ok || !out.ok) throw new Error(out.error || '请填写 API 密钥，或点击跳过。');
      await refreshBootstrap();
      await loadOnboarding();
      onToast('AI 已连接');
      goNext();
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存 AI 失败。');
    } finally {
      setBusy(false);
    }
  };

  const savePix = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true); setError('');
    try {
      const r = await fetch('/api/system/connections/checkout/pix_manual', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fields: { chave: pixKey, nome: pixName, cidade: pixCity }, activate: true }),
      });
      const out = await r.json();
      if (!r.ok || !out.ok) throw new Error(out.error || '请填写你的收款密钥，或点击跳过。');
      await refreshBootstrap();
      await loadOnboarding();
      onToast('收款已配置');
      goNext();
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存收款设置失败。');
    } finally {
      setBusy(false);
    }
  };

  const finish = async (dest: 'dashboard' | 'proposals' | 'agents') => {
    await fetch('/api/system/onboarding/complete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ skipped: false }),
    });
    onFinishTo(dest);
  };

  const skipLater = async () => {
    await fetch('/api/system/onboarding/complete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ skipped: true }),
    });
    onClose();
  };

  return (
    <div className="onb-overlay" role="dialog" aria-modal="true" aria-label="ZapFlow 新手引导">
      <div className="onb-shell">
        <aside className="onb-rail">
          <div className="onb-rail-top">
            <span className="onb-brand">
              <ZapFlowLogo size={28} />
              <strong>{systemName || 'ZapFlow OS'}</strong>
            </span>
            <p className="onb-rail-desc">通过简短的步骤完成基础配置。任何步骤都可以跳过，之后再在“连接”中调整。</p>
          </div>

          <div className="onb-rail-progress">
            <RingGauge percent={readyPercent} label={`${readyPercent}%`} color="var(--lima)" />
            <div>
              <strong>{readyCount} / 4 已完成</strong>
              <span>本地 SQLite 数据库已启用</span>
            </div>
          </div>

          <ol className="onb-rail-steps" aria-label="步骤">
            {STEPS.map((s, i) => {
              const isDone =
                (s.id === 'whatsapp' && waReady) ||
                (s.id === 'ia' && iaReady) ||
                (s.id === 'checkout' && pixReady) ||
                i < idx;
              return (
                <li key={s.id}>
                  <button
                    type="button"
                    aria-current={i === idx ? 'step' : undefined}
                    className={`onb-rail-step ${i === idx ? 'active' : isDone ? 'done' : ''}`}
                    onClick={() => { setError(''); setStep(s.id); }}
                  >
                    <span className="onb-step-ico">{isDone && i !== idx ? <Check size={14} /> : s.icon}</span>
                    <span className="onb-step-txt">
                      <strong>{s.label}</strong>
                      <small>{s.sub}</small>
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>

          <button type="button" className="onb-rail-close" onClick={skipLater}>
            稍后完成 <X size={15} />
          </button>
        </aside>

        <main className="onb-main">
          {error && <p className="proposal-error" role="alert">{error}</p>}

          {step === 'perfil' && (
            <section className="onb-stage">
              <p className="onb-kicker mono">第 1 步 / 共 4 步 · 身份</p>
              <h1>我们来准备你的工作空间。</h1>
              <p className="onb-sub">
                此名称会显示在面板、通知以及商业提案的页眉中。
              </p>
              <form onSubmit={saveProfile} className="onb-card">
                <div className="sys-form-grid">
                  <label className="sys-field">
                    <span>系统名称</span>
                    <input required value={systemName} onChange={(e) => setSystemName(e.target.value)} placeholder="ZapFlow OS" />
                  </label>
                  <label className="sys-field">
                    <span>你的姓名</span>
                    <input required value={operatorName} onChange={(e) => setOperatorName(e.target.value)} placeholder="例如：张明" />
                  </label>
                  <label className="sys-field">
                    <span>操作员邮箱</span>
                    <input type="email" value={operatorEmail} onChange={(e) => setOperatorEmail(e.target.value)} placeholder="you@example.com" />
                  </label>
                  <label className="sys-field">
                    <span>主要行业</span>
                    <input value={defaultNiche} onChange={(e) => setDefaultNiche(e.target.value)} placeholder="例如：代理机构、诊所、理发店、通用" />
                  </label>
                </div>
                <div className="onb-actions">
                  <button type="submit" className="btn btn-acao" disabled={busy}>
                    保存并继续 <ArrowRight size={15} />
                  </button>
                </div>
              </form>
            </section>
          )}

          {step === 'whatsapp' && (
            <section className="onb-stage">
              <p className="onb-kicker mono">第 2 步 / 共 4 步 · WHATSAPP</p>
              <h1>连接业务使用的 WhatsApp。</h1>
              <p className="onb-sub">
                两种方式：<strong>Meta 官方 API</strong>（推荐用于 CRM）或 <strong>二维码（Baileys）</strong> 用于快速测试。
              </p>
              <div className="onb-wa-warn" role="note">
                <AlertTriangle size={18} />
                <div>
                  <strong>Baileys 非官方。</strong>
                  <p>
                    它模仿 WhatsApp Web，并未获得 Meta 认可。群发、大量自动消息或联系不认识你的人
                    可能会<strong>导致号码被封禁</strong>。要真正运营 CRM，请在
                    连接 → WhatsApp → Meta 中使用<strong>WhatsApp Cloud API（官方）</strong>。如果使用二维码，请使用备用号码，不要向陌生名单群发。
                  </p>
                </div>
              </div>
              <div className="onb-card">
                <div className="sys-native-row">
                  <div>
                    <strong>Baileys（本地二维码 · 非官方）</strong>
                    <p>
                      {wa.connectedUser
                        ? `已连接为 ${wa.connectedUser.name}`
                        : `当前状态：${wa.status}`}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="btn btn-acao"
                    disabled={esperandoQr || wa.status === 'connected'}
                    onClick={async () => {
                      const r = await fetch('/api/whatsapp/connect', { method: 'POST' });
                      if (r.ok) setWaAoVivo(await r.json());
                      onToast('正在生成二维码…');
                    }}
                  >
                    <QrCode size={15} /> {esperandoQr ? (wa.qrDataUrl ? '等待扫码…' : '正在生成二维码…') : '生成二维码'}
                  </button>
                </div>
                {wa.qrDataUrl && (
                  <div className="sys-qr-wrap">
                    <img src={wa.qrDataUrl} alt="WhatsApp 二维码" width={210} height={210} />
                    <span>打开 WhatsApp → 已关联的设备 → 关联设备</span>
                  </div>
                )}
                <div className="onb-actions">
                  <button type="button" className="btn btn-acao" onClick={goNext}>
                    {waReady ? '继续' : '暂时跳过'} <ArrowRight size={15} />
                  </button>
                </div>
              </div>
            </section>
          )}

          {step === 'ia' && (
            <section className="onb-stage">
              <p className="onb-kicker mono">第 3 步 / 共 4 步 · 智能</p>
              <h1>选择你的 AI（BYOK）。</h1>
              <p className="onb-sub">
                密钥以 AES-256 加密存储于本地数据库，用于接待、提案和咨询功能。
              </p>
              <form onSubmit={saveAi} className="onb-card">
                <div className="onb-provider-pills" role="radiogroup" aria-label="AI 服务商">
                  {AI_PROVIDERS.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      className={`onb-provider-pill ${aiProvider === p.id ? 'active' : ''}`}
                      onClick={() => { setAiProvider(p.id); setAiModel(p.model); }}
                    >
                      <span className="sys-brand-tile">{p.code}</span>
                      <strong>{p.name}</strong>
                    </button>
                  ))}
                </div>
                <div className="sys-form-grid">
                  <label className="sys-field">
                    <span>模型</span>
                    <input className="mono" value={aiModel} onChange={(e) => setAiModel(e.target.value)} />
                  </label>
                  <label className="sys-field">
                    <span>API 密钥</span>
                    <input type="password" className="mono" value={aiKey} onChange={(e) => setAiKey(e.target.value)} placeholder="sk-… / sk-ant-… / AIza…" />
                  </label>
                </div>
                <div className="onb-actions">
                  <button type="button" className="btn" onClick={goNext}>暂时跳过 →</button>
                  <button type="submit" className="btn btn-acao" disabled={busy}>
                    <Sparkles size={15} /> {busy ? '正在保存…' : '保存并继续'}
                  </button>
                </div>
              </form>
            </section>
          )}

          {step === 'checkout' && (
            <section className="onb-stage">
              <p className="onb-kicker mono">第 4 步 / 共 4 步 · 收款</p>
              <h1>你如何收取提案款项？</h1>
              <p className="onb-sub">
                填写你的收款密钥，即可在 CRM 中直接生成 EMVCo 二维码。Mercado Pago、Stripe 和 Asaas 位于“连接”中。
              </p>
              <form onSubmit={savePix} className="onb-card">
                <div className="sys-form-grid">
                  <label className="sys-field span-2">
                    <span>收款密钥</span>
                    <input value={pixKey} onChange={(e) => setPixKey(e.target.value)} placeholder="身份证号、统一社会信用代码、邮箱、手机号或随机密钥" />
                  </label>
                  <label className="sys-field">
                    <span>收款人名称</span>
                    <input value={pixName} onChange={(e) => setPixName(e.target.value)} />
                  </label>
                  <label className="sys-field">
                    <span>城市</span>
                    <input value={pixCity} onChange={(e) => setPixCity(e.target.value)} />
                  </label>
                </div>
                <div className="onb-actions">
                  <button type="button" className="btn" onClick={goNext}>暂时跳过 →</button>
                  <button type="submit" className="btn btn-acao" disabled={busy}>
                    {busy ? '正在保存…' : '保存并完成'}
                  </button>
                </div>
              </form>
            </section>
          )}

          {step === 'pronto' && (
            <section className="onb-stage">
              <p className="onb-kicker mono">全部就绪</p>
              <h1>可以开始运营了。</h1>
              <p className="onb-sub">本地数据库已启用：<code className="mono">data/crm.sqlite</code>。所有内容都可在“连接”中调整。</p>
              <ul className="onb-checklist">
                {[
                  { key: 'whatsapp' as const, label: 'WhatsApp', ok: waReady, missing: '未连接 WhatsApp，提案在连接前保持草稿状态', jump: 'whatsapp' as StepId },
                  { key: 'ia' as const, label: 'AI (BYOK)', ok: iaReady, missing: '未设置 BYOK 密钥，回复和提案将使用本地引擎', jump: 'ia' as StepId },
                  { key: 'voz' as const, label: '语音 zh-CN', ok: true, missing: '', jump: 'pronto' as StepId },
                  { key: 'checkout' as const, label: '结账 / 收款', ok: pixReady, missing: '未配置收款/结账，催收功能将停用', jump: 'checkout' as StepId },
                ].map((item) => (
                  <li key={item.key}>
                    <span className="onb-check-left">
                      <span className={`selo ${item.ok ? 'selo-ok' : ''}`}>{item.ok ? <><Check size={12} /> 已开启</> : '稍后'}</span>
                      <strong>{item.label}</strong>
                      {!item.ok && <small>{item.missing}</small>}
                    </span>
                    {!item.ok && (
                      <button type="button" className="sys-inline-btn" onClick={() => setStep(item.jump)}>
                        立即开启
                      </button>
                    )}
                  </li>
                ))}
              </ul>
              <div className="onb-actions start">
                <button type="button" className="btn btn-acao" onClick={() => finish('proposals')}>
                  打开提案
                </button>
                <button type="button" className="btn" onClick={() => finish('agents')}>
                  打开咨询
                </button>
                <button type="button" className="btn" onClick={() => finish('dashboard')}>
                  进入面板
                </button>
              </div>
            </section>
          )}
        </main>
      </div>
    </div>
  );
}
