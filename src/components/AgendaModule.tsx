import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { BuscaCliente } from './ui/BuscaCliente';
import {
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  History,
  Plus,
  RefreshCw,
  Settings,
  User,
  Users,
  Video,
  X,
  XCircle,
} from 'lucide-react';
import type { BootstrapData, MeetingItem } from '../types';
import { emitZapFlowSync } from '../lib/liveSync';

interface AvailabilitySlot {
  start: string;
  end: string;
  time: string;
  available: boolean;
  conflictSource: string | null;
  conflictTitle: string | null;
}

interface Props {
  data: BootstrapData;
  initialContactId?: string;
  initialShowNew?: boolean;
  onConsumedShowNew?: () => void;
  reloadBootstrap: () => Promise<void>;
  toast: (msg: string) => void;
  openGoogleSettings: () => void;
}

export function AgendaModule({
  data,
  initialContactId = '',
  initialShowNew = false,
  onConsumedShowNew,
  reloadBootstrap,
  toast,
  openGoogleSettings,
}: Props) {
  const [calMonth, setCalMonth] = useState(() => {
    const n = new Date();
    return new Date(n.getFullYear(), n.getMonth(), 1);
  });
  const [selectedDay, setSelectedDay] = useState(() => new Date().toISOString().slice(0, 10));
  const [availability, setAvailability] = useState<AvailabilitySlot[]>([]);
  const [availLoading, setAvailLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);

  // Drawer de criar / editar reunião
  const [drawerMode, setDrawerMode] = useState<'none' | 'create' | 'detail'>('none');
  const [selectedMeeting, setSelectedMeeting] = useState<MeetingItem | null>(null);
  const [meetingHistory, setMeetingHistory] = useState<any[]>([]);
  const [saving, setSaving] = useState(false);

  // Form criar
  const [formContactId, setFormContactId] = useState(initialContactId || data.contacts[0]?.id || '');
  const [formAgentId, setFormAgentId] = useState(data.agents[0]?.id || '');
  const [formDealId, setFormDealId] = useState('');
  const [formTitle, setFormTitle] = useState('对齐会议');
  const [formDate, setFormDate] = useState(() => `${new Date().toISOString().slice(0, 10)}T14:00`);
  const [formDuration, setFormDuration] = useState('30');
  const [formAttendees, setFormAttendees] = useState('');
  const [formNotes, setFormNotes] = useState('');
  const [formCreateMeet, setFormCreateMeet] = useState(true);
  const [formManualMeet, setFormManualMeet] = useState('');
  const [formSendConfirm, setFormSendConfirm] = useState(true);

  // Form reagendar / cancelar
  const [reschedDate, setReschedDate] = useState('');
  const [reschedDuration, setReschedDuration] = useState('30');
  const [reschedTitle, setReschedTitle] = useState('');
  const [reschedNotes, setReschedNotes] = useState('');
  const [cancelReason, setCancelReason] = useState('');

  useEffect(() => {
    if (initialContactId) setFormContactId(initialContactId);
  }, [initialContactId]);

  useEffect(() => {
    if (initialShowNew) {
      setDrawerMode('create');
      onConsumedShowNew?.();
    }
  }, [initialShowNew, onConsumedShowNew]);

  useEffect(() => {
    if (drawerMode === 'none') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawerMode('none');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawerMode]);

  const gcal = data.googleCalendar;

  const loadAvailability = useCallback(async (dayIso: string, dur = 30) => {
    setAvailLoading(true);
    try {
      const r = await fetch(`/api/meetings/availability?date=${encodeURIComponent(dayIso)}&duration=${dur}`);
      const out = await r.json();
      if (out.ok) setAvailability(out.slots || []);
    } catch {
      setAvailability([]);
    } finally {
      setAvailLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAvailability(selectedDay, Number(formDuration) || 30);
  }, [selectedDay, formDuration, data.meetings.length, loadAvailability]);

  const openMeetingDetail = async (m: MeetingItem) => {
    setSelectedMeeting(m);
    setReschedDate(m.scheduled_at.slice(0, 16));
    setReschedDuration(String(m.duration_minutes || 30));
    setReschedTitle(m.title);
    setReschedNotes(m.notes || '');
    setCancelReason('');
    setDrawerMode('detail');
    try {
      const r = await fetch(`/api/meetings/${m.id}/history`);
      const out = await r.json();
      if (out.ok) setMeetingHistory(out.history || []);
    } catch {
      setMeetingHistory([]);
    }
  };

  const handleSyncGoogle = async () => {
    setSyncing(true);
    try {
      const r = await fetch('/api/integrations/google-calendar/sync', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      const out = await r.json();
      if (!r.ok || !out.ok) {
        toast(out.error || '与 Google 日历同步失败。');
      } else {
        await reloadBootstrap();
        await loadAvailability(selectedDay, Number(formDuration) || 30);
        emitZapFlowSync(['agenda', 'dashboard']);
        toast(`Google 日历已同步：新增 +${out.created}，更新 ${out.updated}，取消 ${out.canceled}。`);
      }
    } catch {
      toast('同步 Google 日历出错。');
    } finally {
      setSyncing(false);
    }
  };

  const handleCreateMeeting = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formContactId) {
      toast('请选择一个客户进行预约。');
      return;
    }
    setSaving(true);
    try {
      const attendees = formAttendees
        .split(/[,;\n]/)
        .map((s) => s.trim())
        .filter((s) => s.includes('@'));
      const r = await fetch('/api/meetings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contact_id: formContactId,
          agent_id: formAgentId || null,
          deal_id: formDealId || null,
          title: formTitle.trim() || '会议',
          scheduled_at: formDate,
          duration_minutes: Number(formDuration) || 30,
          attendees,
          notes: formNotes,
          create_meet: formCreateMeet,
          meet_url: formManualMeet.trim(),
          send_confirmation: formSendConfirm,
        }),
      });
      const out = await r.json();
      if (!r.ok || !out.ok) {
        toast(out.error || '无法预约会议。');
        return;
      }
      setSelectedDay(formDate.slice(0, 10));
      setDrawerMode('none');
      setFormNotes('');
      setFormManualMeet('');
      await reloadBootstrap();
      emitZapFlowSync(['agenda', 'kanban', 'dashboard']);
      if (out.googleSyncWarning) {
        toast(out.googleSyncWarning);
      } else if (out.meeting?.meet_url) {
        toast('会议已创建，并生成官方 Google Meet 链接。');
      } else {
        toast('会议已添加到日程。');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleReschedule = async () => {
    if (!selectedMeeting) return;
    setSaving(true);
    try {
      const r = await fetch(`/api/meetings/${selectedMeeting.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: reschedTitle.trim() || selectedMeeting.title,
          scheduled_at: reschedDate,
          duration_minutes: Number(reschedDuration) || 30,
          notes: reschedNotes,
        }),
      });
      const out = await r.json();
      if (!r.ok || !out.ok) {
        toast(out.error || '重新预约出错。');
        return;
      }
      setSelectedMeeting(out.meeting);
      setSelectedDay(reschedDate.slice(0, 10));
      await reloadBootstrap();
      emitZapFlowSync(['agenda', 'dashboard']);
      const hr = await fetch(`/api/meetings/${selectedMeeting.id}/history`);
      const ho = await hr.json();
      if (ho.ok) setMeetingHistory(ho.history || []);
      toast(out.linkChanged ? '已重新预约，并更新新的 Google Meet 链接。' : '会议已重新预约（保留原链接）。');
    } finally {
      setSaving(false);
    }
  };

  const handleMarkDone = async () => {
    if (!selectedMeeting) return;
    setSaving(true);
    try {
      const r = await fetch(`/api/meetings/${selectedMeeting.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'done', send_notification: false }),
      });
      const out = await r.json();
      if (out.ok) {
        setSelectedMeeting(out.meeting);
        await reloadBootstrap();
        emitZapFlowSync(['agenda', 'dashboard']);
        toast('会议已标记为已完成。');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleCancel = async () => {
    if (!selectedMeeting) return;
    setSaving(true);
    try {
      const r = await fetch(`/api/meetings/${selectedMeeting.id}/cancel`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: cancelReason }),
      });
      const out = await r.json();
      if (!r.ok || !out.ok) {
        toast(out.error || '取消会议出错。');
        return;
      }
      setSelectedMeeting(out.meeting);
      await reloadBootstrap();
      emitZapFlowSync(['agenda', 'dashboard']);
      toast('会议已取消并同步。');
    } finally {
      setSaving(false);
    }
  };

  // Cálculo do calendário mensal + grade semanal
  const year = calMonth.getFullYear();
  const month = calMonth.getMonth();
  const firstDow = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const prevMonthDays = new Date(year, month, 0).getDate();
  const cells: { iso: string; day: number; inMonth: boolean }[] = [];
  for (let i = firstDow - 1; i >= 0; i--) {
    const d = prevMonthDays - i;
    const dt = new Date(year, month - 1, d);
    cells.push({ iso: dt.toISOString().slice(0, 10), day: d, inMonth: false });
  }
  for (let d = 1; d <= daysInMonth; d++) {
    const dt = new Date(year, month, d);
    cells.push({ iso: dt.toISOString().slice(0, 10), day: d, inMonth: true });
  }
  while (cells.length % 7 !== 0) {
    const d = cells.length - firstDow - daysInMonth + 1;
    const dt = new Date(year, month + 1, d);
    cells.push({ iso: dt.toISOString().slice(0, 10), day: d, inMonth: false });
  }
  const monthLabel = calMonth.toLocaleDateString('zh-CN', { month: 'long', year: 'numeric' });
  const activeMeetings = useMemo(() => data.meetings.filter((m) => m.status !== 'canceled'), [data.meetings]);
  const dayMeetings = useMemo(
    () => data.meetings.filter((m) => m.scheduled_at.startsWith(selectedDay)),
    [data.meetings, selectedDay]
  );

  const selDateObj = new Date(`${selectedDay}T12:00:00`);
  const startOfWeek = new Date(selDateObj);
  startOfWeek.setDate(selDateObj.getDate() - selDateObj.getDay());
  const weekDays = Array.from({ length: 7 }, (_, idx) => {
    const d = new Date(startOfWeek);
    d.setDate(startOfWeek.getDate() + idx);
    return {
      iso: d.toISOString().slice(0, 10),
      label: `${d.getDate()} · ${['周日', '周一', '周二', '周三', '周四', '周五', '周六'][idx]}`,
    };
  });
  const hours = ['08', '09', '10', '11', '12', '13', '14', '15', '16', '17', '18'];

  return (
    <div className="miolo" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Faixa de status Google Calendar & Google Meet */}
      <div className="ag-status-bar">
        <div className="ag-status-left">
          <span className={`fin-status-dot tone-${gcal?.connected ? 'ok' : 'warn'}`}>
            {gcal?.connected
              ? `Google 日历已连接 · ${gcal.email || ''} (${gcal.selectedCalendarSummary})`
              : '日程处于本地模式——请在“连接”中连接 Google 日历，以生成官方 Google Meet 链接'}
          </span>
          {gcal?.lastSyncAt && (
            <span className="ag-sync-meta mono">
              上次同步：{new Date(gcal.lastSyncAt).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}
            </span>
          )}
        </div>
        <div className="ag-status-actions">
          {gcal?.connected && (
            <button type="button" className="btn" disabled={syncing} onClick={handleSyncGoogle}>
              <RefreshCw size={13} /> {syncing ? '同步中…' : '同步 Google'}
            </button>
          )}
          <button type="button" className="btn btn-quieto" onClick={openGoogleSettings}>
            <Settings size={13} /> {gcal?.connected ? '管理 Google 日历' : '连接 Google 日历'}
          </button>
        </div>
      </div>

      <div className="agenda-layout">
        {/* Esquerda: Grade Semanal Horária */}
        <section className="semana-wrap">
          <div className="semana-topo">
            <div>
              <div style={{ fontSize: 18, fontWeight: 800, letterSpacing: '-0.025em' }}>
                {weekDays[0].label.split(' · ')[0]}–{weekDays[6].label.split(' · ')[0]} {monthLabel}
              </div>
              <div style={{ fontSize: 12.5, color: 'var(--tinta-3)' }}>
                点击空闲时段即可预约，点击预约可重新预约、查看历史和 Meet 链接。
              </div>
            </div>
            <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <button
                className="btn"
                type="button"
                onClick={() => {
                  const prev = new Date(selDateObj);
                  prev.setDate(prev.getDate() - 7);
                  setSelectedDay(prev.toISOString().slice(0, 10));
                  setCalMonth(new Date(prev.getFullYear(), prev.getMonth(), 1));
                }}
                aria-label="上一周"
              >
                <ChevronLeft size={16} />
              </button>
              <button
                className="btn"
                type="button"
                onClick={() => {
                  const now = new Date();
                  setCalMonth(new Date(now.getFullYear(), now.getMonth(), 1));
                  setSelectedDay(now.toISOString().slice(0, 10));
                }}
              >
                今天
              </button>
              <button
                className="btn"
                type="button"
                onClick={() => {
                  const next = new Date(selDateObj);
                  next.setDate(next.getDate() + 7);
                  setSelectedDay(next.toISOString().slice(0, 10));
                  setCalMonth(new Date(next.getFullYear(), next.getMonth(), 1));
                }}
                aria-label="下一周"
              >
                <ChevronRight size={16} />
              </button>
              <button
                className="btn btn-acao"
                type="button"
                onClick={() => {
                  setFormDate(`${selectedDay}T14:00`);
                  setDrawerMode('create');
                }}
              >
                <Plus size={15} /> 新建会议
              </button>
            </div>
          </div>

          <div className="semana-grade">
            <div className="semana-cab" style={{ cursor: 'default' }}>时间</div>
            {weekDays.map((wd) => (
              <button
                key={wd.iso}
                type="button"
                className={`semana-cab ${wd.iso === selectedDay ? 'hoje' : ''}`}
                onClick={() => setSelectedDay(wd.iso)}
              >
                {wd.label}
              </button>
            ))}

            {hours.map((hh) => (
              <React.Fragment key={hh}>
                <div className="semana-hora">{hh}:00</div>
                {weekDays.map((wd, dayIdx) => {
                  const slotMeetings = activeMeetings.filter(
                    (m) => m.scheduled_at.startsWith(wd.iso) && m.scheduled_at.slice(11, 13) === hh
                  );
                  return (
                    <section
                      key={`${wd.iso}-${hh}`}
                      className="semana-cel"
                      onClick={() => {
                        setSelectedDay(wd.iso);
                        setFormDate(`${wd.iso}T${hh}:00`);
                        setDrawerMode('create');
                      }}
                    >
                      {slotMeetings.map((m, evIdx) => (
                        <button
                          key={m.id}
                          type="button"
                          className={`evento-bloco ev-${(dayIdx + evIdx) % 4} ${m.status === 'done' ? 'is-done' : ''}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            openMeetingDetail(m);
                          }}
                        >
                          <strong style={{ lineHeight: 1.2 }}>{m.title}</strong>
                          <span style={{ fontSize: 11, opacity: 0.85 }}>{m.contact_name || '无客户'}</span>
                          <span className="evento-pill-ok">
                            <Video size={11} /> {m.meet_url ? 'Meet' : '日程'} · {m.scheduled_at.slice(11, 16)}
                          </span>
                        </button>
                      ))}
                    </section>
                  );
                })}
              </React.Fragment>
            ))}
          </div>
        </section>

        {/* Direita: Mini-Calendário + Disponibilidade + Compromissos do Dia */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <section className="cal-active-card">
            <div className="cal-topo">
              <div className="cal-mes">{monthLabel}</div>
              <div style={{ display: 'flex', gap: 6 }}>
                <button className="cal-nav-btn" type="button" onClick={() => setCalMonth(new Date(year, month - 1, 1))} aria-label="上个月">
                  <ChevronLeft size={16} />
                </button>
                <button className="cal-nav-btn" type="button" onClick={() => setCalMonth(new Date(year, month + 1, 1))} aria-label="下个月">
                  <ChevronRight size={16} />
                </button>
              </div>
            </div>

            <div className="cal-grade">
              {['日', '一', '二', '三', '四', '五', '六'].map((w, i) => (
                <div key={i} className="cal-semana">{w}</div>
              ))}
              {cells.map((c) => {
                const items = activeMeetings.filter((m) => m.scheduled_at.startsWith(c.iso));
                return (
                  <button
                    key={c.iso}
                    type="button"
                    className={`cal-dia ${c.inMonth ? '' : 'fora'} ${items.length > 0 ? 'tem-evento' : ''} ${selectedDay === c.iso ? 'selecionado' : ''}`}
                    onClick={() => setSelectedDay(c.iso)}
                  >
                    <span className="cal-dia-num">{c.day}</span>
                    {items.length > 0 && <span className="cal-dia-ponto" aria-hidden="true" />}
                  </button>
                );
              })}
            </div>
          </section>

          {/* Disponibilidade do dia */}
          <section className="trk-panel">
            <div className="trk-panel-head">
              <div>
                <h3>可用时段 ({selectedDay.slice(8, 10)}/{selectedDay.slice(5, 7)})</h3>
                <p>
                  {availLoading
                    ? '正在检查可用时间…'
                    : `空闲 ${availability.filter((s) => s.available).length} · 已占用 ${availability.filter((s) => !s.available).length}`}
                </p>
              </div>
            </div>
            <div className="ag-slots-grid">
              {availability.slice(0, 16).map((slot) => (
                <button
                  key={slot.start}
                  type="button"
                  disabled={!slot.available}
                  className={`ag-slot-btn mono ${slot.available ? 'is-free' : 'is-busy'}`}
                  title={slot.available ? `预约 ${slot.time}` : `已占用：${slot.conflictTitle || '预约'}`}
                  onClick={() => {
                    setFormDate(slot.start);
                    setDrawerMode('create');
                  }}
                >
                  {slot.time}
                </button>
              ))}
            </div>
          </section>

          {/* Compromissos do dia */}
          <section className="trk-panel">
            <div className="trk-panel-head">
              <div>
                <h3>日期 {selectedDay.slice(8, 10)}/{selectedDay.slice(5, 7)}</h3>
                <p>{dayMeetings.length} 个预约</p>
              </div>
            </div>
            {dayMeetings.length === 0 ? (
              <div className="raia-vazia">这一天空闲。点击可用时段进行预约。</div>
            ) : (
              <div className="trk-flat-list">
                {dayMeetings.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    className="fin-ops-row"
                    onClick={() => openMeetingDetail(m)}
                  >
                    <div>
                      <strong>{m.title}</strong>
                      <span>
                        {m.contact_name || '无客户'} · {m.scheduled_at.slice(11, 16)} ({m.duration_minutes || 30}m)
                        {m.agent_name ? ` · ${m.agent_name}` : ''}
                      </span>
                    </div>
                    <span className={`fin-status-dot tone-${m.status === 'canceled' ? 'alerta' : m.status === 'done' ? 'ok' : 'warn'}`}>
                      {m.status === 'canceled' ? '已取消' : m.status === 'done' ? '已完成' : m.meet_url ? 'Meet' : '已预约'}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>

      {/* DRAWER: CRIAR NOVA REUNIÃO */}
      {drawerMode === 'create' && (
        <aside className="proposal-drawer-backdrop" role="dialog" aria-modal="true" aria-label="预约会议" onClick={() => setDrawerMode('none')}>
          <section className="proposal-drawer" onClick={(e) => e.stopPropagation()}>
            <div className="proposal-drawer-head">
              <div>
                <span className="proposal-kicker">日程 & GOOGLE MEET</span>
                <h3>预约会议</h3>
              </div>
              <button type="button" className="btn btn-quieto" aria-label="关闭" onClick={() => setDrawerMode('none')}>
                <X size={16} />
              </button>
            </div>

            <form className="proposal-fields" onSubmit={handleCreateMeeting}>
              <label>
                客户
                <BuscaCliente required clientes={data.contacts} valor={formContactId} onChange={(id) => setFormContactId(id)} />
              </label>

              <label>
                会议主题
                <input required value={formTitle} onChange={(e) => setFormTitle(e.target.value)} placeholder="例如：提案演示" />
              </label>

              <div className="sys-form-grid">
                <label>
                  日期和时间
                  <input required type="datetime-local" className="mono" value={formDate} onChange={(e) => setFormDate(e.target.value)} />
                </label>
                <label>
                  时长
                  <select value={formDuration} onChange={(e) => setFormDuration(e.target.value)}>
                    <option value="15">15 min</option>
                    <option value="30">30 min</option>
                    <option value="45">45 min</option>
                    <option value="60">1 小时</option>
                    <option value="90">1h30</option>
                  </select>
                </label>
              </div>

              <div className="sys-form-grid">
                <label>
                  负责智能体
                  <select value={formAgentId} onChange={(e) => setFormAgentId(e.target.value)}>
                    <option value="">未关联智能体</option>
                    {data.agents.map((a) => (
                      <option key={a.id} value={a.id}>{a.name}</option>
                    ))}
                  </select>
                </label>
                <label>
                  订单 / 商机（可选）
                  <select value={formDealId} onChange={(e) => setFormDealId(e.target.value)}>
                    <option value="">暂无</option>
                    {data.orders.map((o) => (
                      <option key={o.id} value={o.id}>{o.customer_name} · {o.item_name}</option>
                    ))}
                  </select>
                </label>
              </div>

              <label>
                参会人（邮箱用逗号分隔）
                <input value={formAttendees} onChange={(e) => setFormAttendees(e.target.value)} placeholder="client@example.com, partner@example.com" />
              </label>

              <label>
                备注 / 议程
                <textarea rows={2} value={formNotes} onChange={(e) => setFormNotes(e.target.value)} placeholder="对话要点…" />
              </label>

              {gcal?.connected ? (
                <label className="trk-check-row">
                  <input type="checkbox" checked={formCreateMeet} onChange={(e) => setFormCreateMeet(e.target.checked)} />
                  通过 Google 日历自动生成官方 Google Meet 链接
                </label>
              ) : (
                <div className="ag-info-note">
                  <span>Google 日历未连接——不会生成虚构链接。请在“连接”中连接，或在下方填写手动链接。</span>
                  <input value={formManualMeet} onChange={(e) => setFormManualMeet(e.target.value)} placeholder="可选视频链接（https://meet.google.com/...）" />
                </div>
              )}

              <label className="trk-check-row">
                <input type="checkbox" checked={formSendConfirm} onChange={(e) => setFormSendConfirm(e.target.checked)} />
                在 WhatsApp 自动发送确认（{data.whatsapp.status === 'connected' ? 'WhatsApp 在线' : 'WhatsApp 已断开'}）
              </label>

              <div className="proposal-drawer-actions">
                <button type="button" className="btn" onClick={() => setDrawerMode('none')}>取消</button>
                <button type="submit" className="btn btn-acao" disabled={saving}>
                  <Calendar size={14} /> {saving ? '正在预约…' : '确认预约'}
                </button>
              </div>
            </form>
          </section>
        </aside>
      )}

      {/* DRAWER: DETALHES, REAGENDAMENTO, CANCELAMENTO E HISTÓRICO */}
      {drawerMode === 'detail' && selectedMeeting && (
        <aside className="proposal-drawer-backdrop" role="dialog" aria-modal="true" aria-label="会议详情" onClick={() => setDrawerMode('none')}>
          <section className="proposal-drawer" onClick={(e) => e.stopPropagation()}>
            <div className="proposal-drawer-head">
              <div>
                <span className="proposal-kicker">
                  {selectedMeeting.google_event_id ? '已与 GOOGLE 日历同步' : '本地预约'}
                </span>
                <h3>{selectedMeeting.title}</h3>
              </div>
              <button type="button" className="btn btn-quieto" aria-label="关闭" onClick={() => setDrawerMode('none')}>
                <X size={16} />
              </button>
            </div>

            <div className="proposal-fields">
              <ul className="trk-cov-list">
                <li>
                  <span><User size={12} /> 客户</span>
                  <strong>{selectedMeeting.contact_name || '—'}</strong>
                </li>
                <li>
                  <span><Clock size={12} /> 时间</span>
                  <strong className="mono">
                    {selectedMeeting.scheduled_at.slice(8, 10)}/{selectedMeeting.scheduled_at.slice(5, 7)}/{selectedMeeting.scheduled_at.slice(0, 4)} 于 {selectedMeeting.scheduled_at.slice(11, 16)} ({selectedMeeting.duration_minutes || 30}m)
                  </strong>
                </li>
                <li>
                  <span>状态</span>
                  <strong className={`fin-status-dot tone-${selectedMeeting.status === 'canceled' ? 'alerta' : selectedMeeting.status === 'done' ? 'ok' : 'warn'}`}>
                    {selectedMeeting.status === 'canceled' ? '已取消' : selectedMeeting.status === 'done' ? '已完成' : '已预约'}
                  </strong>
                </li>
                {selectedMeeting.agent_name && (
                  <li><span>智能体</span><strong>{selectedMeeting.agent_name}</strong></li>
                )}
                <li>
                  <span><Video size={12} /> Google Meet</span>
                  {selectedMeeting.meet_url ? (
                    <a href={selectedMeeting.meet_url} target="_blank" rel="noreferrer" className="btn btn-quieto" style={{ minHeight: 28, padding: '2px 8px' }}>
                      打开 Meet <ExternalLink size={12} />
                    </a>
                  ) : (
                    <strong style={{ color: 'var(--tinta-3)' }}>不可用（未生成链接）</strong>
                  )}
                </li>
                {(selectedMeeting.attendees || []).length > 0 && (
                  <li>
                    <span><Users size={12} /> 参会人</span>
                    <strong>{(selectedMeeting.attendees || []).map((a) => a.email).join(', ')}</strong>
                  </li>
                )}
              </ul>

              {selectedMeeting.status === 'scheduled' && (
                <>
                  <h4 className="fin-subhead">重新预约或编辑</h4>
                  <label>
                    主题
                    <input value={reschedTitle} onChange={(e) => setReschedTitle(e.target.value)} />
                  </label>
                  <div className="sys-form-grid">
                    <label>
                      新的日期和时间
                      <input type="datetime-local" className="mono" value={reschedDate} onChange={(e) => setReschedDate(e.target.value)} />
                    </label>
                    <label>
                      时长（分钟）
                      <select value={reschedDuration} onChange={(e) => setReschedDuration(e.target.value)}>
                        <option value="15">15 min</option>
                        <option value="30">30 min</option>
                        <option value="45">45 min</option>
                        <option value="60">60 min</option>
                        <option value="90">90 min</option>
                      </select>
                    </label>
                  </div>
                  <label>
                    备注
                    <textarea rows={2} value={reschedNotes} onChange={(e) => setReschedNotes(e.target.value)} />
                  </label>

                  <div className="proposal-drawer-actions">
                    <button type="button" className="btn btn-acao" disabled={saving} onClick={handleReschedule}>
                      保存 / 重新预约
                    </button>
                    <button type="button" className="btn" disabled={saving} onClick={handleMarkDone}>
                      <CheckCircle2 size={14} /> 完成
                    </button>
                  </div>

                  <h4 className="fin-subhead">取消预约</h4>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <input
                      className="input"
                      placeholder="取消原因（可选）"
                      value={cancelReason}
                      onChange={(e) => setCancelReason(e.target.value)}
                    />
                    <button type="button" className="btn" disabled={saving} onClick={handleCancel}>
                      <XCircle size={14} /> 取消
                    </button>
                  </div>
                </>
              )}

              <h4 className="fin-subhead"><History size={12} /> 变更历史</h4>
              {meetingHistory.length === 0 ? (
                <p className="cli-d-muted">暂无更多记录。</p>
              ) : (
                <div className="trk-flat-list">
                  {meetingHistory.map((h) => (
                    <div key={h.id} className="trk-flat-item">
                      <div className="trk-flat-main">
                        <strong>{h.summary || h.action}</strong>
                        <span>{h.actor} · {h.action}</span>
                      </div>
                      <span className="mono" style={{ fontSize: 11, color: 'var(--tinta-3)', whiteSpace: 'nowrap' }}>
                        {String(h.created_at || '').slice(0, 16).replace('T', ' ')}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        </aside>
      )}
    </div>
  );
}
