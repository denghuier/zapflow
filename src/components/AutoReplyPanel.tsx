import React, { useEffect, useState } from 'react';
import { Bot, Clock, MessageSquareText, Plus, Send, Sparkles, Trash2, X } from 'lucide-react';

interface Keyword {
  id: string;
  words: string;
  reply: string;
  enabled: boolean;
}

interface AutoReplyConfig {
  enabled: boolean;
  aiFallback: boolean;
  cooldownMin: number;
  humanPauseHours: number;
  aiDebounceSec: number;
  welcome: { enabled: boolean; text: string };
  away: { enabled: boolean; start: string; end: string; days: number[]; text: string };
  followup?: { text: string };
  keywords: Keyword[];
}

const DIAS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

/** Painel de respostas automáticas do WhatsApp: palavra-chave, boas-vindas, fora do horário e IA. */
export const AutoReplyPanel: React.FC<{ onClose: () => void; onToast?: (msg: string) => void }> = ({ onClose, onToast }) => {
  const [cfg, setCfg] = useState<AutoReplyConfig | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [teste, setTeste] = useState('');
  const [resultado, setResultado] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/settings/auto-reply')
      .then((r) => r.json())
      .then(setCfg)
      .catch(() => onToast?.('无法加载自动回复。'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);

  if (!cfg) {
    return (
      <div className="ar-overlay" onClick={onClose}>
        <aside className="ar-panel" onClick={(e) => e.stopPropagation()}>
          <p style={{ padding: 24, color: 'var(--tinta-3)' }}>加载中…</p>
        </aside>
      </div>
    );
  }

  const set = (patch: Partial<AutoReplyConfig>) => setCfg({ ...cfg, ...patch });
  const setKw = (id: string, patch: Partial<Keyword>) =>
    set({ keywords: cfg.keywords.map((k) => (k.id === id ? { ...k, ...patch } : k)) });

  async function salvar() {
    setSalvando(true);
    try {
      const r = await fetch('/api/settings/auto-reply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(cfg),
      });
      const j = await r.json();
      if (j.config) setCfg(j.config);
      onToast?.('自动回复已保存。');
    } catch {
      onToast?.('保存失败。');
    } finally {
      setSalvando(false);
    }
  }

  async function testar() {
    await salvar();
    const r = await fetch('/api/settings/auto-reply/test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: teste, name: '张明', isNew: true }),
    });
    const j = await r.json();
    setResultado(j.reply ? `[${j.reply.kind}] ${j.reply.text}` : cfg?.aiFallback ? '没有规则命中 → 由 AI 回复。' : '没有规则命中 → 无回复。');
  }

  return (
    <div className="ar-overlay" onClick={onClose}>
      <aside className="ar-panel" role="dialog" aria-label="自动回复" onClick={(e) => e.stopPropagation()}>
        <header className="ar-head">
          <div>
            <span className="ar-kicker">
              <Bot size={13} /> WhatsApp
            </span>
            <h2>自动回复</h2>
            <p>客户发来消息后，ZapFlow 会立即回复。使用 {'{nome}'} 表示名字。</p>
          </div>
          <button className="bento-arrow" type="button" onClick={onClose} aria-label="关闭">
            <X size={15} />
          </button>
        </header>

        <div className="ar-body">
          <label className="ar-switch-row is-main">
            <span>
              <strong>开启自动回复</strong>
              <small>关闭后不会自动发送任何内容（规则和 AI 均不发送）。</small>
            </span>
            <input type="checkbox" checked={cfg.enabled} onChange={(e) => set({ enabled: e.target.checked })} />
          </label>

          <section className="ar-card">
            <label className="ar-switch-row">
              <span>
                <strong>
                  <MessageSquareText size={14} /> 欢迎语
                </strong>
                <small>新联系人的第一条消息。</small>
              </span>
              <input type="checkbox" checked={cfg.welcome.enabled} onChange={(e) => set({ welcome: { ...cfg.welcome, enabled: e.target.checked } })} />
            </label>
            <textarea className="input" rows={3} value={cfg.welcome.text} onChange={(e) => set({ welcome: { ...cfg.welcome, text: e.target.value } })} />
          </section>

          <section className="ar-card">
            <label className="ar-switch-row">
              <span>
                <strong>
                  <Clock size={14} /> 非工作时间
                </strong>
                <small>消息在工作时间外到达时发送提醒（北京时间）。</small>
              </span>
              <input type="checkbox" checked={cfg.away.enabled} onChange={(e) => set({ away: { ...cfg.away, enabled: e.target.checked } })} />
            </label>
            <div className="ar-hours">
              <input className="input mono" type="time" value={cfg.away.start} onChange={(e) => set({ away: { ...cfg.away, start: e.target.value } })} />
              <span>至</span>
              <input className="input mono" type="time" value={cfg.away.end} onChange={(e) => set({ away: { ...cfg.away, end: e.target.value } })} />
            </div>
            <div className="ar-days">
              {DIAS.map((d, i) => {
                const on = cfg.away.days.includes(i);
                return (
                  <button
                    key={d}
                    type="button"
                    className={`ar-day ${on ? 'is-on' : ''}`}
                    aria-pressed={on}
                    onClick={() => set({ away: { ...cfg.away, days: on ? cfg.away.days.filter((x) => x !== i) : [...cfg.away.days, i].sort() } })}
                  >
                    {d}
                  </button>
                );
              })}
            </div>
            <textarea className="input" rows={3} value={cfg.away.text} onChange={(e) => set({ away: { ...cfg.away, text: e.target.value } })} />
            <label className="ar-inline">
              同一联系人最多每隔
              <input className="input mono" type="number" min={0} value={cfg.cooldownMin} onChange={(e) => set({ cooldownMin: Number(e.target.value) })} />
              分钟重复提醒一次
            </label>
          </section>

          <section className="ar-card">
            <label className="ar-inline">
              当人工客服回复后，暂停该联系人的 AI 和自动回复
              <input className="input mono" type="number" min={0} max={720} value={cfg.humanPauseHours ?? 12} onChange={(e) => set({ humanPauseHours: Number(e.target.value) })} />
              小时（0 = 不暂停）
            </label>
          </section>

          <section className="ar-card">
            <label className="ar-inline">
              AI 会等待客户
              <input className="input mono" type="number" min={0} max={60} value={cfg.aiDebounceSec ?? 8} onChange={(e) => set({ aiDebounceSec: Number(e.target.value) })} />
              秒无新消息后统一回复（0 = 逐条回复）
            </label>
          </section>

          <section className="ar-card">
            <div className="ar-switch-row">
              <span>
                <strong>关键词</strong>
                <small>消息包含任一关键词（以逗号分隔）时，回复对应文本。</small>
              </span>
              <button
                className="btn"
                type="button"
                onClick={() => set({ keywords: [...cfg.keywords, { id: `kw_${Date.now()}`, words: '', reply: '', enabled: true }] })}
              >
                <Plus size={14} /> 规则
              </button>
            </div>
            {cfg.keywords.length === 0 && <p className="ar-empty">暂无规则。</p>}
            {cfg.keywords.map((k) => (
              <div key={k.id} className="ar-kw">
                <div className="ar-kw-top">
                  <input type="checkbox" checked={k.enabled} onChange={(e) => setKw(k.id, { enabled: e.target.checked })} aria-label="启用规则" />
                  <input className="input" placeholder="价格, 费用, 多少钱" value={k.words} onChange={(e) => setKw(k.id, { words: e.target.value })} />
                  <button className="bento-arrow" type="button" aria-label="删除规则" onClick={() => set({ keywords: cfg.keywords.filter((x) => x.id !== k.id) })}>
                    <Trash2 size={14} />
                  </button>
                </div>
                <textarea className="input" rows={2} placeholder="回复内容" value={k.reply} onChange={(e) => setKw(k.id, { reply: e.target.value })} />
              </div>
            ))}
          </section>

          <section className="ar-card">
            <span className="ar-switch-row" style={{ padding: 0 }}>
              <span>
                <strong>
                  <Send size={14} /> 跟进
                </strong>
                <small>
                  对话中“跟进”按钮的文案。点击后会填入消息输入框，由您调整后发送。在“连接”中配置 AI 密钥后，AI 会根据此模板和客户历史重写。使用 {'{nome}'} 和 {'{assunto}'}（客户提到的主题）。
                </small>
              </span>
            </span>
            <textarea className="input" rows={3} value={cfg.followup?.text ?? ''} onChange={(e) => set({ followup: { text: e.target.value } })} />
          </section>

          <label className="ar-switch-row ar-card">
            <span>
              <strong>
                <Sparkles size={14} /> AI 回复其余消息
              </strong>
              <small>若未命中任何关键词，由 AI 智能体回复（需在“连接”中配置密钥）。</small>
            </span>
            <input type="checkbox" checked={cfg.aiFallback} onChange={(e) => set({ aiFallback: e.target.checked })} />
          </label>

          <section className="ar-card">
            <strong style={{ fontSize: 13 }}>测试</strong>
            <div className="ar-kw-top">
              <input className="input" placeholder="以客户口吻输入…" value={teste} onChange={(e) => setTeste(e.target.value)} />
              <button className="btn" type="button" onClick={testar} disabled={!teste.trim()}>
                测试
              </button>
            </div>
            {resultado && <p className="ar-result">{resultado}</p>}
          </section>
        </div>

        <footer className="ar-foot">
          <button className="btn" type="button" onClick={onClose}>
            关闭
          </button>
          <button className="btn btn-acao" type="button" onClick={salvar} disabled={salvando}>
            {salvando ? '保存中…' : '保存'}
          </button>
        </footer>
      </aside>
    </div>
  );
};
