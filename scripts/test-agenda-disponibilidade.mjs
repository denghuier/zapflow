/**
 * Reunião salva com fuso precisa bloquear o horário correspondente na agenda local.
 * Ex.: 21:00 em 上海 (UTC+8) = 13:00Z do mesmo dia.
 *   NODE_ENV=test ZAPFLOW_TEST_MEMORY=1 node scripts/test-agenda-disponibilidade.mjs
 */
import assert from 'node:assert/strict';

if (process.env.NODE_ENV !== 'test' || process.env.ZAPFLOW_TEST_MEMORY !== '1') {
  throw new Error('Execute com NODE_ENV=test ZAPFLOW_TEST_MEMORY=1 para usar o banco isolado em memória.');
}
process.env.TZ = 'Asia/Shanghai';

const { db, uid } = await import('../server/db.mjs');
await import('../server/kanban.mjs'); // cria contacts.updated_at, como o servidor faz ao subir
const { createMeeting, getAvailability, updateGoogleCalendarConfig } = await import('../server/google-calendar.mjs');

const day = '2031-03-12';
updateGoogleCalendarConfig({ automation: { workHoursStart: '18:00', workHoursEnd: '23:00', timezone: 'Asia/Shanghai' } });
const contactId = uid('cnt');
db.prepare("INSERT INTO contacts (id, name, phone, created_at) VALUES (?, 'Teste Fuso', '5511900000001', ?)").run(contactId, new Date().toISOString());

const out = await createMeeting({
  contact_id: contactId,
  title: 'Reunião à noite',
  scheduled_at: `${day}T21:00:00+08:00`,
  duration_minutes: 30,
  send_confirmation: false,
});
assert.equal(out.ok, true);

const avail = await getAvailability({ date: day, durationMinutes: 30 });
const slot21 = avail.slots.find((s) => s.time === '21:00');
assert.ok(slot21, 'a grade tem o horário das 21:00');
assert.equal(slot21.available, false, '21:00 deve estar ocupado pela reunião salva em UTC (13:00Z do mesmo dia)');
assert.equal(avail.slots.find((s) => s.time === '20:00').available, true, '20:00 continua livre');

console.log('✅ Disponibilidade considera reuniões salvas com fuso.');
