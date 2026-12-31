import React, { useState } from 'react';
import { ArrowLeft, ArrowRight, Check, ChevronDown, Eye, EyeOff, Lock, ShieldCheck } from 'lucide-react';
import { ZapFlowLogo } from './ZapFlowLogo';
import { Mascote } from './Mascote';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: string;
}

interface AuthGateProps {
  initialized: boolean;
  onAuthenticated: (user: AuthUser, opts?: { firstSetup?: boolean }) => void;
  /** 仅展示页面（?preview=instalacao）：不向服务器发送任何请求。 */
  preview?: boolean;
}

function getPasswordStrength(pwd: string): { score: number; label: string; tone: 'weak' | 'mid' | 'strong' } {
  if (!pwd) return { score: 0, label: '', tone: 'weak' };
  let score = 0;
  if (pwd.length >= 8) score += 1;
  if (pwd.length >= 12) score += 1;
  if (/[A-Za-zÀ-ÿ]/.test(pwd) && /\d/.test(pwd)) score += 1;
  if (/[^A-Za-zÀ-ÿ0-9]/.test(pwd)) score += 1;
  if (score <= 1) return { score: 1, label: '弱', tone: 'weak' };
  if (score <= 2) return { score: 2, label: '中', tone: 'mid' };
  return { score: 3, label: '强', tone: 'strong' };
}

export const AuthGate: React.FC<AuthGateProps> = ({ initialized, onAuthenticated, preview = false }) => {
  const [step, setStep] = useState<1 | 2>(1);
  const [previewDone, setPreviewDone] = useState(false);
  const [aceitouTermos, setAceitouTermos] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);

  // 第 2 步：创建账号时同步填写企业资料
  const [companyName, setCompanyName] = useState('');
  const [segment, setSegment] = useState('');
  const [whatWeDo, setWhatWeDo] = useState('');
  const [whoWeServe, setWhoWeServe] = useState('');
  const [toneOfVoice, setToneOfVoice] = useState('');
  const [blacklist, setBlacklist] = useState('');
  const [forbiddenJargon, setForbiddenJargon] = useState('');

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const strength = getPasswordStrength(password);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || `请求失败（HTTP ${res.status}）`);
      onAuthenticated(json.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : '登录失败。');
    } finally {
      setBusy(false);
    }
  };

  const handleNextStep = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (name.trim().length < 2) return setError('请填写完整姓名。');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setError('请输入有效的邮箱地址。');
    if (password.length < 8 || !/[A-Za-zÀ-ÿ]/.test(password) || !/\d/.test(password)) {
      return setError('密码至少 8 位，且需同时包含字母和数字。');
    }
    if (password !== confirmPassword) return setError('两次输入的密码不一致。');
    setStep(2);
  };

  const handleCompleteSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (preview) {
      setPreviewDone(true);
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/auth/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          password,
          companyProfile: {
            companyName: companyName.trim(),
            segment: segment.trim(),
            whatWeDo: whatWeDo.trim(),
            whoWeServe: whoWeServe.trim(),
            toneOfVoice: toneOfVoice.trim(),
            blacklist,
            forbiddenJargon,
          },
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || `请求失败（HTTP ${res.status}）`);
      onAuthenticated(json.user, { firstSetup: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : '创建账号失败。');
    } finally {
      setBusy(false);
    }
  };

  if (!initialized) {
    // 创建账号：与"新功能"同一舞台样式，背景为面板截图并配吉祥物。
    // 之后进入欢迎页和初始引导（PrimeiraConta.tsx）。
    const titulo = step === 1 ? '创建你的账号' : '填写企业信息';
    const descricao =
      step === 1
        ? '你将成为本系统的所有者。之后只有你邀请的人才能登录。'
        : '企业名称会显示在面板和提案中。其余信息用于让 AI 了解你的业务风格，也可以稍后再填。';
    return (
      <div className="nv pc pc-setup is-aberta" role="main" aria-label="ZapFlow 安装向导">
        <div className="bv-aurora" aria-hidden="true">
          <i className="bv-mancha bv-mancha-1" />
          <i className="bv-mancha bv-mancha-2" />
          <i className="bv-mancha bv-mancha-3" />
        </div>
        <div className="bv-pontos" aria-hidden="true" />
        <div className="pc-fundo" aria-hidden="true">
          <img src="/primeira-conta/fundo.jpg" alt="" draggable={false} />
        </div>

        <div className="nv-tudo">
          <header className="nv-topo">
            <span className="nv-marca">
              <ZapFlowLogo size={26} />
              <b>ZapFlow</b>
              <span>安装向导</span>
            </span>
            <span className="pc-seguro" title="HttpOnly 会话、scrypt 密码加密、CSRF 防护与防暴力破解">
              <ShieldCheck size={15} /> 密码已加密，会话受保护
            </span>
          </header>

          <div className="pc-setup-centro">
            {preview && (
              <div className="onb-preview-note" role="status">
                <strong>预览模式。</strong>{' '}
                {previewDone
                  ? '一切就绪：在全新安装时，这里会创建账号并进入初始引导。本次未保存任何数据。'
                  : '这是首次打开 ZapFlow 时显示的安装页面。你在此输入的任何内容都不会被保存。'}{' '}
                <a href="/">返回控制台</a>
              </div>
            )}

            <div className="pc-setup-cabeca">
              <div className="pc-setup-boneco" aria-hidden="true">
                <Mascote key={step} pose={step === 1 ? 'acena' : 'feliz'} tamanho={92} className="entra" />
                <span key={`f-${step}`} className="nv-fala">
                  {step === 1 ? '你好！我是 ZapFlow。' : '马上就好！'}
                </span>
              </div>
              <h1 key={`t-${step}`} className="nv-titulo">
                {titulo}
              </h1>
              <p key={`p-${step}`} className="nv-desc">
                {descricao}
              </p>
            </div>

            <div className="pc-cartao" key={`c-${step}`}>
              {step === 1 ? (
                <form className="auth-form" onSubmit={handleNextStep}>
                  {error && <div className="auth-error" role="alert">{error}</div>}

                  <label className="auth-field">
                    <span>你的姓名</span>
                    <input className="input" placeholder="例如：张明" value={name} onChange={(e) => setName(e.target.value)} required autoFocus autoComplete="name" />
                  </label>

                  <label className="auth-field">
                    <span>登录邮箱</span>
                    <input
                      className="input"
                      type="email"
                      autoComplete="username"
                      placeholder="you@yourcompany.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      required
                    />
                  </label>

                  <div className="auth-grid-2">
                    <label className="auth-field">
                      <span>密码</span>
                      <div className="auth-pwd-wrap">
                        <input
                          className="input"
                          type={showPwd ? 'text' : 'password'}
                          autoComplete="new-password"
                          placeholder="至少 8 位，含字母和数字"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          required
                        />
                        <button type="button" className="auth-pwd-eye" onClick={() => setShowPwd((v) => !v)} aria-label={showPwd ? '隐藏密码' : '显示密码'}>
                          {showPwd ? <EyeOff size={15} /> : <Eye size={15} />}
                        </button>
                      </div>
                    </label>
                    <label className="auth-field">
                      <span>确认密码</span>
                      <input
                        className="input"
                        type={showPwd ? 'text' : 'password'}
                        autoComplete="new-password"
                        placeholder="再次输入密码"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        required
                      />
                    </label>
                  </div>
                  {password && (
                    <div className={`auth-strength is-${strength.tone}`}>
                      <div className="auth-strength-bars">
                        <i className={strength.score >= 1 ? 'on' : ''} />
                        <i className={strength.score >= 2 ? 'on' : ''} />
                        <i className={strength.score >= 3 ? 'on' : ''} />
                      </div>
                      <span>强度：{strength.label}</span>
                    </div>
                  )}

                  <div className="auth-actions-row">
                    <button type="submit" className="nv-btn nv-btn-acao auth-submit">
                      继续 <ArrowRight size={16} />
                    </button>
                  </div>
                </form>
              ) : (
                <form className="auth-form" onSubmit={handleCompleteSetup}>
                  {error && <div className="auth-error" role="alert">{error}</div>}

                  <div className="auth-grid-2">
                    <label className="auth-field">
                      <span>企业名称</span>
                      <input className="input" placeholder="例如：星辰诊所" value={companyName} onChange={(e) => setCompanyName(e.target.value)} autoFocus />
                    </label>
                    <label className="auth-field">
                      <span>行业</span>
                      <input className="input" placeholder="例如：医疗、法律" value={segment} onChange={(e) => setSegment(e.target.value)} />
                    </label>
                  </div>

                  <label className="auth-field">
                    <span>企业主营</span>
                    <textarea className="textarea" rows={2} placeholder="用一两句话说明你们销售或交付什么" value={whatWeDo} onChange={(e) => setWhatWeDo(e.target.value)} />
                  </label>

                  <details className="pc-mais">
                    <summary>
                      AI 如何接待客户 <small>可选</small>
                      <ChevronDown size={16} aria-hidden="true" />
                    </summary>
                    <div className="pc-mais-corpo">
                      <div className="auth-grid-2">
                        <label className="auth-field">
                          <span>你的目标客户</span>
                          <input className="input" placeholder="理想客户及所解决的痛点" value={whoWeServe} onChange={(e) => setWhoWeServe(e.target.value)} />
                        </label>
                        <label className="auth-field">
                          <span>语气风格</span>
                          <input className="input" placeholder="例如：专业、直接、亲切" value={toneOfVoice} onChange={(e) => setToneOfVoice(e.target.value)} />
                        </label>
                      </div>
                      <div className="auth-grid-2">
                        <label className="auth-field">
                          <span>禁止话题</span>
                          <input className="input" placeholder="用逗号分隔" value={blacklist} onChange={(e) => setBlacklist(e.target.value)} />
                        </label>
                        <label className="auth-field">
                          <span>不使用的词语</span>
                          <input className="input" placeholder="例如：亲，限时秒杀" value={forbiddenJargon} onChange={(e) => setForbiddenJargon(e.target.value)} />
                        </label>
                      </div>
                    </div>
                  </details>

                  <label className="auth-terms">
                    <input type="checkbox" checked={aceitouTermos} onChange={(e) => setAceitouTermos(e.target.checked)} required />
                    <span>
                      我已阅读并同意{' '}
                      <a href="/termos-de-uso.html" target="_blank" rel="noreferrer">
                        使用条款
                      </a>
                      。我知悉扫码登录的 WhatsApp（Baileys）并非官方接口，且我会负责管理客户数据。
                    </span>
                  </label>

                  <div className="auth-actions-row">
                    <button type="button" className="nv-btn nv-btn-ghost" onClick={() => { setError(''); setStep(1); }} disabled={busy}>
                      <ArrowLeft size={16} /> 返回
                    </button>
                    <button type="submit" className="nv-btn nv-btn-acao auth-submit" disabled={busy}>
                      {busy ? '正在创建账号…' : '创建账号并进入'} <Check size={16} />
                    </button>
                  </div>
                </form>
              )}
            </div>

            <div className="nv-passos pc-setup-passos" aria-label={`第 ${step} 步，共 2 步`}>
              <span className={step === 1 ? 'atual' : 'feito'}>
                <i />
              </span>
              <span className={step === 2 ? 'atual' : ''}>
                <i />
              </span>
              <span className="nv-conta">第 {step} 步 / 共 2 步</span>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="auth-gate">
      <div className="auth-dots" aria-hidden="true" />
      <div className={`auth-card ${!initialized && step === 2 ? 'is-wide' : ''}`}>
        <div className="auth-brand">
          <div className="auth-logo-box">
            <ZapFlowLogo size={34} />
          </div>
          <div>
            <strong>ZapFlow OS</strong>
            <span>{initialized ? '安全登录' : '初始安装受保护'}</span>
          </div>
          <span className="auth-sec-pill" title="HttpOnly 会话、scrypt 哈希、CSRF 防护与防暴力破解">
            <ShieldCheck size={13} /> 全程加密
          </span>
        </div>

        {initialized ? (
          <form className="auth-form" onSubmit={handleLogin}>
            <div className="auth-head">
              <h1>登录工作台</h1>
              <p>使用管理员邮箱和密码登录 CRM。</p>
            </div>

            {error && <div className="auth-error" role="alert">{error}</div>}

            <label className="auth-field">
              <span>邮箱</span>
              <input
                className="input"
                type="email"
                autoComplete="username"
                placeholder="you@yourcompany.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                autoFocus
              />
            </label>

            <label className="auth-field">
              <span>密码</span>
              <div className="auth-pwd-wrap">
                <input
                  className="input"
                  type={showPwd ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
                <button
                  type="button"
                  className="auth-pwd-eye"
                  onClick={() => setShowPwd((v) => !v)}
                  aria-label={showPwd ? '隐藏密码' : '显示密码'}
                >
                  {showPwd ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
            </label>

            <button type="submit" className="btn btn-acao auth-submit" disabled={busy}>
              <Lock size={14} /> {busy ? '验证中…' : '登录 ZapFlow'}
            </button>
          </form>
        ) : null}

        <footer className="auth-footer">
          <span>HttpOnly Cookie · scrypt 加密 · CSRF 防护 · 防暴力破解限流</span>
        </footer>
      </div>
    </div>
  );
};
