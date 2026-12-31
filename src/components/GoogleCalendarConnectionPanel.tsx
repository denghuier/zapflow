import React, { useCallback, useEffect, useState } from 'react';
import { Calendar, CheckCircle2, Copy, ExternalLink, RefreshCw, Unlink } from 'lucide-react';
import type { GoogleCalendarStatus } from '../types';
import { emitZapFlowSync } from '../lib/liveSync';
import { copyToClipboard } from '../lib/clipboard';

interface Props {
  initialStatus?: GoogleCalendarStatus;
  refreshBootstrap: () => Promise<void>;
  onToast: (msg: string) => void;
}

export function GoogleCalendarConnectionPanel({ initialStatus, refreshBootstrap, onToast }: Props) {
  const [status, setStatus] = useState<GoogleCalendarStatus | null>(initialStatus || null);
  const [clientId, setClientId] = useState(initialStatus?.clientId || '');
  const [clientSecret, setClientSecret] = useState('');
  const [redirectUri, setRedirectUri] = useState(initialStatus?.redirectUri || '');
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; msg: string } | null>(null);

  const loadStatus = useCallback(async () => {
    try {
      const r = await fetch('/api/integrations/google-calendar/status');
      const out = await r.json();
      if (out.ok) {
        setStatus(out);
        setClientId(out.clientId || '');
        setRedirectUri(out.redirectUri || '');
      }
    } catch {}
  }, []);

  useEffect(() => {
    loadStatus();
    const params = new URLSearchParams(window.location.search);
    if (params.get('gcal') === 'connected') {
      onToast('Google Calendar 账号连接成功！');
      refreshBootstrap();
    } else if (params.get('gcal') === 'error') {
      onToast(`Google 连接错误：${params.get('reason') || '已取消授权'}`);
    }
  }, [loadStatus, onToast, refreshBootstrap]);

  const auto = status?.automation;

  const saveConfig = async (extraAutomation?: Partial<GoogleCalendarStatus['automation']>) => {
    setSaving(true);
    try {
      const r = await fetch('/api/integrations/google-calendar/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clientId: clientId.trim(),
          clientSecret: clientSecret.trim() || undefined,
          redirectUri: redirectUri.trim(),
          automation: extraAutomation ? { ...(auto || {}), ...extraAutomation } : auto,
        }),
      });
      const out = await r.json();
      if (!r.ok || !out.ok) {
        onToast(out.error || '保存 Google Calendar 配置失败。');
      } else {
        setStatus(out);
        setClientSecret('');
        await refreshBootstrap();
        emitZapFlowSync(['agenda', 'connections']);
        onToast('Google Calendar 配置已保存。');
      }
    } finally {
      setSaving(false);
    }
  };

  const startOAuth = async () => {
    try {
      const r = await fetch('/api/integrations/google-calendar/auth-url');
      const out = await r.json();
      if (!r.ok || !out.ok || !out.url) {
        onToast(out.error || '请先填写 Client ID 和 Client Secret。');
        return;
      }
      window.open(out.url, '_self');
    } catch {
      onToast('无法启动 Google OAuth2 授权流程。');
    }
  };

  const testConnection = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const r = await fetch('/api/integrations/google-calendar/test', { method: 'POST' });
      const out = await r.json();
      if (out.ok) {
        setTestResult({ ok: true, msg: `已连接到“${out.calendarSummary}” (${out.timeZone}) · ${out.ms}ms` });
        onToast('Google Calendar 集成验证通过！');
      } else {
        setTestResult({ ok: false, msg: out.error || '集成测试失败。' });
      }
    } finally {
      setTesting(false);
    }
  };

  const syncNow = async () => {
    setSyncing(true);
    try {
      const r = await fetch('/api/integrations/google-calendar/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      });
      const out = await r.json();
      if (out.ok) {
        await Promise.all([loadStatus(), refreshBootstrap()]);
        emitZapFlowSync(['agenda']);
        onToast(`同步完成：新增 ${out.created}，更新 ${out.updated}，取消 ${out.canceled}。`);
      } else {
        onToast(out.error || '同步 Google Calendar 失败。');
      }
    } finally {
      setSyncing(false);
    }
  };

  const disconnect = async () => {
    const r = await fetch('/api/integrations/google-calendar/disconnect', { method: 'POST' });
    const out = await r.json();
    if (out.ok) {
      setStatus(out);
      setTestResult(null);
      await refreshBootstrap();
      emitZapFlowSync(['agenda', 'connections']);
      onToast('Google Calendar 账号已断开连接。您可以随时重新连接。');
    }
  };

  const selectCal = async (calendarId: string) => {
    const r = await fetch('/api/integrations/google-calendar/select-calendar', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ calendarId }),
    });
    const out = await r.json();
    if (out.ok) {
      setStatus(out);
      await refreshBootstrap();
      emitZapFlowSync(['agenda']);
      onToast(`当前日历已切换为 ${out.selectedCalendarSummary}。`);
    }
  };

  return (
    <div className="sys-native-box" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="sys-native-row">
        <div>
          <strong>Google Calendar 与 Google Meet 状态</strong>
          <p>
            {status?.connected
              ? `已连接为 ${status.email || 'Google 账号'} · 当前日历：${status.selectedCalendarSummary}`
              : status?.configured
                ? 'OAuth 凭据已保存 — 点击“连接 Google 账号”授权访问日历。'
                : '请在 Google Cloud Console 中填写 Client ID 和 Client Secret（需启用 Google Calendar API）。'}
          </p>
        </div>
        <div className="sys-detail-actions">
          {!status?.connected ? (
            <button type="button" className="btn btn-acao" disabled={!status?.configured} onClick={startOAuth}>
              <ExternalLink size={14} /> 连接 Google 账号
            </button>
          ) : (
            <>
              <button type="button" className="btn" disabled={testing} onClick={testConnection}>
                <CheckCircle2 size={14} /> {testing ? '测试中...' : '测试集成'}
              </button>
              <button type="button" className="btn" disabled={syncing} onClick={syncNow}>
                <RefreshCw size={14} /> {syncing ? '同步中...' : '同步'}
              </button>
              <button type="button" className="btn" onClick={startOAuth}>
                <Calendar size={14} /> 重新连接
              </button>
              <button type="button" className="btn btn-perigo" onClick={disconnect}>
                <Unlink size={14} /> 断开连接
              </button>
            </>
          )}
        </div>
      </div>

      {testResult && (
        <div className={testResult.ok ? 'ag-test-ok' : 'proposal-error'}>
          {testResult.msg}
        </div>
      )}

      {/* Seleção de calendário quando conectado */}
      {status?.connected && (
        <div className="sys-form-grid">
          <div className="ag-field">
            <label className="rotulo">同步日历</label>
            <select
              className="select"
              value={status.selectedCalendarId}
              onChange={(e) => selectCal(e.target.value)}
            >
              {(status.calendars?.length
                ? status.calendars
                : [{ id: 'primary', summary: '主日历' }]
              ).map((cal) => (
                <option key={cal.id} value={cal.id}>
                  {cal.summary} {cal.primary ? '（主要）' : ''}
                </option>
              ))}
            </select>
          </div>
          <div style={{ display: 'flex', alignItems: 'flex-end' }}>
            <button
              type="button"
              className="btn"
              onClick={async () => {
                const r = await fetch('/api/integrations/google-calendar/calendars');
                const out = await r.json();
                if (out.ok) {
                  await loadStatus();
                  onToast(`已加载 ${out.calendars.length} 个日历。`);
                } else {
                  onToast(out.error || '获取日历列表失败。');
                }
              }}
            >
              <RefreshCw size={13} /> 刷新日历
            </button>
          </div>
        </div>
      )}

      {/* Credenciais OAuth2 oficiais */}
      <div className="sys-form-grid">
        <div className="ag-field">
          <label className="rotulo">OAuth Client ID (Google Cloud)</label>
          <input
            className="input"
            value={clientId}
            onChange={(e) => setClientId(e.target.value)}
            placeholder="xxxx.apps.googleusercontent.com"
          />
        </div>
        <div className="ag-field">
          <label className="rotulo">OAuth Client Secret {status?.hasClientSecret ? '（已保存并加密）' : ''}</label>
          <input
            className="input"
            type="password"
            value={clientSecret}
            onChange={(e) => setClientSecret(e.target.value)}
            placeholder={status?.hasClientSecret ? '••••••••（留空保持不变）' : 'GOCSPX-...'}
          />
        </div>
      </div>

      <div className="sys-webhook-bar">
        <span>Redirect URI (Google Cloud)</span>
        <code className="mono">{redirectUri || status?.redirectUri || 'http://127.0.0.1:4180/api/integrations/google-calendar/callback'}</code>
        <button
          type="button"
          className="btn btn-quieto"
          onClick={async () => {
            const ok = await copyToClipboard(redirectUri || status?.redirectUri || '');
            onToast(ok ? 'Redirect URI 已复制' : '无法复制');
          }}
        >
          <Copy size={13} /> 复制
        </button>
      </div>

      {/* Regras de automação e permissões de agentes */}
      {auto && (
        <div className="ag-auto-grid">
          <div className="ag-auto-col">
            <h4 className="fin-subhead">日程与 WhatsApp 自动化</h4>
            <label className="trk-check-row">
              <input
                type="checkbox"
                checked={auto.autoCreateMeet}
                onChange={(e) => saveConfig({ autoCreateMeet: e.target.checked })}
              />
              自动创建 Google Meet 链接
            </label>
            <label className="trk-check-row">
              <input
                type="checkbox"
                checked={auto.autoSendConfirmation}
                onChange={(e) => saveConfig({ autoSendConfirmation: e.target.checked })}
              />
              在 WhatsApp 中自动发送确认
            </label>
            <label className="trk-check-row">
              <input
                type="checkbox"
                checked={auto.autoSendReschedule}
                onChange={(e) => saveConfig({ autoSendReschedule: e.target.checked })}
              />
              通知改期并发送新链接
            </label>
            <label className="trk-check-row">
              <input
                type="checkbox"
                checked={auto.autoSendCancel}
                onChange={(e) => saveConfig({ autoSendCancel: e.target.checked })}
              />
              通知客户取消
            </label>
          </div>

          <div className="ag-auto-col">
            <h4 className="fin-subhead">智能体权限与营业时间</h4>
            <label className="trk-check-row">
              <input
                type="checkbox"
                checked={auto.allowAgentsReadAvailability}
                onChange={(e) => saveConfig({ allowAgentsReadAvailability: e.target.checked })}
              />
              智能体可查询可用时间
            </label>
            <label className="trk-check-row">
              <input
                type="checkbox"
                checked={auto.allowAgentsSchedule}
                onChange={(e) => saveConfig({ allowAgentsSchedule: e.target.checked })}
              />
              智能体可创建预约
            </label>
            <label className="trk-check-row">
              <input
                type="checkbox"
                checked={auto.allowAgentsReschedule}
                onChange={(e) => saveConfig({ allowAgentsReschedule: e.target.checked })}
              />
              智能体可改期会议
            </label>
            <div className="sys-form-grid" style={{ marginTop: 6 }}>
              <div className="ag-field">
                <label className="rotulo">开始营业</label>
                <input
                  type="time"
                  className="input mono"
                  value={auto.workHoursStart}
                  onChange={(e) => saveConfig({ workHoursStart: e.target.value })}
                />
              </div>
              <div className="ag-field">
                <label className="rotulo">结束营业</label>
                <input
                  type="time"
                  className="input mono"
                  value={auto.workHoursEnd}
                  onChange={(e) => saveConfig({ workHoursEnd: e.target.value })}
                />
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="sys-detail-actions">
        <button type="button" className="btn btn-acao" disabled={saving} onClick={() => saveConfig()}>
          {saving ? '保存中...' : '保存 OAuth 凭据'}
        </button>
      </div>
    </div>
  );
}
