import { DatabaseSync } from 'node:sqlite';
import { AsyncLocalStorage } from 'node:async_hooks';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '..', 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });

export const BANCO_EM_MEMORIA = process.env.NODE_ENV === 'test' && process.env.ZAPFLOW_TEST_MEMORY === '1';
export const DB_PATH = BANCO_EM_MEMORIA ? ':memory:' : path.join(DATA_DIR, 'crm.sqlite');

// ─── Um banco por unidade ────────────────────────────────────────────────────
// Cada unidade da rede tem o próprio arquivo SQLite. O `db` que todo o servidor
// importa não é uma conexão: ele pergunta, a cada uso, qual unidade está sendo
// atendida agora (AsyncLocalStorage) e repassa a chamada para o banco dela.
// Assim nenhuma consulta precisa de filtro por unidade, e esquecer um filtro
// não tem como vazar dado: os dados das outras unidades nem estão no arquivo.
//
// A unidade principal é o banco de sempre (data/crm.sqlite). Quem já usava o
// ZapFlow continua nela sem perceber nada.

const principal = new DatabaseSync(DB_PATH);
const contextoUnidade = new AsyncLocalStorage();
// Fuso da operação guardado por unidade (ver operationTimezone).
const fusoGuardado = new Map();
let abrirUnidade = null; // (unidadeId) => DatabaseSync; registrado por rede.mjs
let idPrincipal = null;
let bootFechado = false;
const ddlDoBoot = []; // CREATE/ALTER rodados na subida, reaplicados em cada banco de unidade
const ganchosDeUnidade = []; // funções de esquema e dados iniciais, rodadas em cada banco novo
const avisosSemUnidade = new Set();

const DDL = /^\s*(?:--[^\n]*\n\s*)*(CREATE|ALTER|PRAGMA)\b/i;

function conexaoAtual() {
  const st = contextoUnidade.getStore();
  if (st?.unidadeId && st.unidadeId !== idPrincipal && abrirUnidade) return abrirUnidade(st.unidadeId);
  if (!st && bootFechado) avisarSemUnidade();
  return principal;
}

// Depois da subida, todo acesso ao banco precisa saber de qual unidade é.
// Se algum caminho escapar sem unidade, ele cai na principal e deixa um aviso
// no terminal; o teste de isolamento falha se aparecer qualquer aviso.
function avisarSemUnidade() {
  const onde = (new Error().stack || '').split('\n').slice(3, 6).map((l) => l.trim()).join(' | ');
  if (avisosSemUnidade.has(onde)) return;
  avisosSemUnidade.add(onde);
  console.warn(`[unidade] 未指定门店时访问数据库：${onde}`);
}

// Versão da lista de clientes, por banco: sobe a cada gravação na tabela contacts. A tela de
// Conversas pergunta "mudou?" a cada 4 s e só baixa a lista (que com 10 mil clientes passa de
// 10 MB) quando mudou de verdade.
const ESCREVE_CONTATOS = /\b(INSERT|UPDATE|DELETE|REPLACE)\b[\s\S]*?\bcontacts\b/i;
const versaoContatos = new WeakMap();
const BOOT_ID = Date.now().toString(36);
function subirVersao(conn) {
  versaoContatos.set(conn, (versaoContatos.get(conn) || 0) + 1);
}
export function versaoDosContatos() {
  return `${BOOT_ID}.${versaoContatos.get(conexaoAtual()) || 0}`;
}
function vigiarEscrita(conn, stmt) {
  return new Proxy(stmt, {
    get(alvo, prop) {
      const v = alvo[prop];
      if (prop === 'run')
        return (...args) => {
          const r = v.apply(alvo, args);
          if (r?.changes !== 0) subirVersao(conn);
          return r;
        };
      return typeof v === 'function' ? v.bind(alvo) : v;
    },
  });
}

export const db = new Proxy(
  {},
  {
    get(_alvo, prop) {
      const conn = conexaoAtual();
      if (prop === 'exec' && !bootFechado && !contextoUnidade.getStore()) {
        return (sql) => {
          if (DDL.test(String(sql))) ddlDoBoot.push(String(sql));
          if (ESCREVE_CONTATOS.test(String(sql))) subirVersao(conn);
          return conn.exec(sql);
        };
      }
      if (prop === 'prepare')
        return (sql, ...resto) => {
          const st = conn.prepare(sql, ...resto);
          return ESCREVE_CONTATOS.test(String(sql)) ? vigiarEscrita(conn, st) : st;
        };
      if (prop === 'exec')
        return (sql) => {
          if (ESCREVE_CONTATOS.test(String(sql))) subirVersao(conn);
          return conn.exec(sql);
        };
      const valor = conn[prop];
      return typeof valor === 'function' ? valor.bind(conn) : valor;
    },
  }
);

/** Roda `fn` com o banco de uma unidade. Tudo que `fn` fizer depois (await, setTimeout) continua na mesma unidade. */
export function naUnidade(unidadeId, fn) {
  return contextoUnidade.run({ unidadeId }, fn);
}

/** Contexto atual (ou null). O objeto é mutável: o filtro de acesso pode corrigir a unidade da requisição. */
export function contextoAtual() {
  return contextoUnidade.getStore() || null;
}

export function entrarNoContexto(store, fn) {
  return contextoUnidade.run(store, fn);
}

/** Guarda o resultado de uma conta pesada durante uma requisição de leitura (GET): o bootstrap
 *  pedia o mesmo resumo financeiro 3 vezes. Em escrita, ou fora de requisição, sempre recalcula. */
export function naRequisicao(chave, fn) {
  const st = contextoUnidade.getStore();
  if (!st || !st.leitura) return fn();
  if (!st.memo) st.memo = new Map();
  if (st.memo.has(chave)) return st.memo.get(chave);
  const v = fn();
  st.memo.set(chave, v);
  return v;
}

export function unidadeAtualId() {
  return contextoUnidade.getStore()?.unidadeId || idPrincipal;
}

export function ehUnidadePrincipal() {
  return unidadeAtualId() === idPrincipal;
}

/** rede.mjs informa como abrir o banco de cada unidade e qual é a principal. */
export function configurarUnidades({ abrir, principalId }) {
  abrirUnidade = abrir;
  idPrincipal = principalId;
}

/**
 * Registra uma função de esquema/dados iniciais. Ela roda agora (na unidade
 * principal, durante a subida) e de novo em todo banco de unidade que abrir.
 */
export function aoAbrirUnidade(fn) {
  ganchosDeUnidade.push(fn);
  return fn();
}

/** Prepara um banco de unidade recém-aberto: mesmo esquema e mesmos dados iniciais da principal. */
export function prepararBancoDeUnidade(conn, unidadeId) {
  conn.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  for (const sql of ddlDoBoot) {
    try {
      conn.exec(sql);
    } catch {}
  }
  return contextoUnidade.run({ unidadeId }, () => {
    for (const fn of ganchosDeUnidade) fn();
  });
}

/** Fim da subida: daqui em diante, acesso sem unidade gera aviso. */
export function fecharBoot() {
  bootFechado = true;
}

export function avisosDeAcessoSemUnidade() {
  return [...avisosSemUnidade];
}

export const bancoPrincipal = principal;

/**
 * Pixels, links curtos, webhooks e o MCP chegam sem login. Na unidade principal
 * a URL continua a mesma de sempre; nas outras ela leva ?u=<unidade>.
 */
export function comUnidade(url) {
  const id = unidadeAtualId();
  if (!id || id === idPrincipal) return url;
  return `${url}${String(url).includes('?') ? '&' : '?'}u=${encodeURIComponent(id)}`;
}

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS contacts (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    phone TEXT NOT NULL UNIQUE,
    stage TEXT NOT NULL DEFAULT 'novo',
    niche TEXT NOT NULL DEFAULT 'geral',
    deal_value REAL NOT NULL DEFAULT 0,
    dossier_json TEXT NOT NULL DEFAULT '{}',
    recommended_product_id TEXT,
    last_message_at TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS messages (
    id TEXT PRIMARY KEY,
    contact_id TEXT NOT NULL,
    sender TEXT NOT NULL, -- 'client' | 'ai' | 'human' | 'system'
    agent_name TEXT,
    body TEXT NOT NULL,
    meta_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL,
    FOREIGN KEY (contact_id) REFERENCES contacts(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS agents (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    role TEXT NOT NULL, -- 'sdr' | 'closer' | 'marketing' | 'followup' | 'support' | 'niche'
    niche TEXT NOT NULL DEFAULT 'geral',
    system_prompt TEXT NOT NULL,
    tools_json TEXT NOT NULL DEFAULT '[]',
    skills_json TEXT NOT NULL DEFAULT '[]',
    active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS workflows (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    nodes_json TEXT NOT NULL,
    edges_json TEXT NOT NULL,
    active INTEGER NOT NULL DEFAULT 1,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS products (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT '服务',
    price REAL NOT NULL DEFAULT 0,
    stock INTEGER NOT NULL DEFAULT -1, -- -1 = ilimitado / serviço
    description TEXT NOT NULL DEFAULT '',
    pitch TEXT NOT NULL DEFAULT '',
    active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS proposals (
    id TEXT PRIMARY KEY,
    contact_id TEXT NOT NULL,
    product_id TEXT,
    title TEXT NOT NULL,
    amount REAL NOT NULL DEFAULT 0,
    content_md TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'draft', -- 'draft' | 'sent' | 'accepted' | 'rejected'
    created_at TEXT NOT NULL,
    FOREIGN KEY (contact_id) REFERENCES contacts(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS meetings (
    id TEXT PRIMARY KEY,
    contact_id TEXT NOT NULL,
    title TEXT NOT NULL,
    scheduled_at TEXT NOT NULL,
    meet_url TEXT NOT NULL,
    notes TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'scheduled', -- 'scheduled' | 'done' | 'canceled'
    created_at TEXT NOT NULL,
    FOREIGN KEY (contact_id) REFERENCES contacts(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS suppliers (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    phone TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT '原料',
    notes TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS orders (
    id TEXT PRIMARY KEY,
    contact_id TEXT,
    customer_name TEXT NOT NULL,
    product_id TEXT,
    item_name TEXT NOT NULL,
    quantity INTEGER NOT NULL DEFAULT 1,
    total_amount REAL NOT NULL DEFAULT 0,
    op_stage TEXT NOT NULL DEFAULT 'recebido', -- 'recebido' | 'preparo' | 'entrega' | 'concluido'
    notes TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS expenses (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT '运营',
    amount REAL NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS custom_tools (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    method TEXT NOT NULL DEFAULT 'GET',
    url TEXT NOT NULL,
    headers_json TEXT NOT NULL DEFAULT '{}',
    body_template TEXT NOT NULL DEFAULT '',
    sample_input TEXT NOT NULL DEFAULT '',
    active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS consult_knowledge (
    id TEXT PRIMARY KEY,
    key TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    blurb TEXT NOT NULL DEFAULT '',
    site TEXT NOT NULL DEFAULT '',
    tags_json TEXT NOT NULL DEFAULT '[]',
    payload_json TEXT NOT NULL DEFAULT '{}',
    hits INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS consult_chats (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL DEFAULT '新查询',
    preview TEXT NOT NULL DEFAULT '',
    saved INTEGER NOT NULL DEFAULT 0,
    turns_json TEXT NOT NULL DEFAULT '[]',
    focus_json TEXT NOT NULL DEFAULT 'null',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
`);

// Safe migrations for existing SQLite databases
try { db.exec('ALTER TABLE products ADD COLUMN min_stock INTEGER NOT NULL DEFAULT 5'); } catch {}
try { db.exec('ALTER TABLE products ADD COLUMN supplier_id TEXT'); } catch {}
try { db.exec("ALTER TABLE custom_tools ADD COLUMN sample_input TEXT NOT NULL DEFAULT ''"); } catch {}
try { db.exec("ALTER TABLE proposals ADD COLUMN doc_type TEXT NOT NULL DEFAULT 'proposta'"); } catch {}
try { db.exec("ALTER TABLE agents ADD COLUMN skills_json TEXT NOT NULL DEFAULT '[]'"); } catch {}

/** Lê a configuração gravada nesta unidade, sem herança. */
export function getSettingDaUnidade(key, fallback = null) {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  if (!row) return fallback;
  try {
    return JSON.parse(row.value);
  } catch {
    return row.value;
  }
}

export function setSettingDaUnidade(key, value) {
  if (key === 'google_calendar_config') fusoGuardado.clear();
  const serialized = typeof value === 'string' ? value : JSON.stringify(value);
  db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, serialized);
}

// Herança de configuração (padrões da empresa): server/padroes.mjs registra quais chaves
// podem vir da empresa e como ler/gravar. Sem registro, tudo é da unidade, como sempre foi.
let heranca = null;
export function definirHerancaDeConfiguracao(h) {
  heranca = h;
}

export function getSetting(key, fallback = null) {
  if (heranca?.chaves.has(key)) return heranca.ler(key, fallback);
  return getSettingDaUnidade(key, fallback);
}

export function setSetting(key, value) {
  if (key === 'google_calendar_config') fusoGuardado.clear();
  if (heranca?.chaves.has(key) && heranca.gravar(key, value)) return;
  setSettingDaUnidade(key, value);
}

// Data "YYYY-MM-DD" no fuso da operação. O servidor costuma rodar em UTC, e
// toISOString().slice(0, 10) vira o dia seguinte a partir das 21h de Brasília.
// O fuso é o configurado em Conexões → Agenda (o mesmo da agenda); padrão: São Paulo.
export const OPERATION_TZ = 'Asia/Shanghai';
// O fuso fica guardado por 1 s por unidade: o financeiro chama localDate milhares de vezes por
// requisição, e cada chamada lia a configuração do banco e criava um Intl novo.
export function operationTimezone() {
  const chave = unidadeAtualId() || '';
  const agora = Date.now();
  const g = fusoGuardado.get(chave);
  if (g && g.ate > agora) return g.tz;
  let tz = OPERATION_TZ;
  const conf = getSetting('google_calendar_config', {})?.automation?.timezone;
  try {
    if (conf) {
      new Intl.DateTimeFormat('en-US', { timeZone: conf });
      tz = conf;
    }
  } catch {}
  fusoGuardado.set(chave, { tz, ate: agora + 1000 });
  return tz;
}
const formatoDoFuso = new Map();
export function localDate(d = new Date()) {
  const tz = operationTimezone();
  let f = formatoDoFuso.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' });
    formatoDoFuso.set(tz, f);
  }
  return f.format(new Date(d));
}

const relogioDoFuso = new Map();
function partesNoFuso(ms) {
  const tz = operationTimezone();
  let f = relogioDoFuso.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' });
    relogioDoFuso.set(tz, f);
  }
  const p = Object.fromEntries(f.formatToParts(new Date(ms)).map((x) => [x.type, Number(x.value)]));
  return p;
}

/** Hora (0–23) no fuso da operação. */
export function horaLocal(d = new Date()) {
  return partesNoFuso(new Date(d).getTime()).hour % 24;
}

/**
 * Instante (ISO em UTC) da meia-noite do dia `dia` (AAAA-MM-DD) no fuso da operação.
 * Os horários são gravados em UTC: "de hoje" é created_at >= inicioDoDiaLocal(), não LIKE 'AAAA-MM-DD%'.
 */
export function inicioDoDiaLocal(dia = localDate()) {
  const [y, m, d] = String(dia).slice(0, 10).split('-').map(Number);
  const alvo = Date.UTC(y, m - 1, d);
  const leitura = (ms) => {
    const p = partesNoFuso(ms);
    return Date.UTC(p.year, p.month - 1, p.day, p.hour % 24, p.minute, p.second);
  };
  // O deslocamento de 12 h antes e 12 h depois cobre o horário de verão. Fica o primeiro instante
  // que já cai no dia: se a meia-noite não existe (o relógio pula para 01:00), é a 01:00.
  const candidatos = [alvo - 12 * 3_600_000, alvo + 12 * 3_600_000]
    .map((ms) => alvo - (leitura(ms) - ms))
    .filter((t) => leitura(t) >= alvo && leitura(t) < alvo + 86_400_000)
    .sort((a, b) => a - b);
  return new Date(candidatos[0] ?? alvo - (leitura(alvo) - alvo)).toISOString();
}

/** [início, fim) do dia no fuso da operação, em ISO UTC, para comparar com created_at. */
export function limitesDoDiaLocal(dia = localDate()) {
  const seguinte = new Date(Date.parse(`${String(dia).slice(0, 10)}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  return [inicioDoDiaLocal(dia), inicioDoDiaLocal(seguinte)];
}

/**
 * Marcos do mês no fuso da unidade aberta, em ISO UTC (como os horários são gravados):
 * início deste mês, início do mês passado, o mesmo instante do mês passado (fimPassado), o fim do mesmo
 * dia do mês passado (fimDiaPassado) e a meia-noite de hoje.
 */
export function marcosDoMes(agora = Date.now()) {
  const dia = localDate(agora);
  const [y, m, d] = dia.split('-').map(Number);
  const p2 = (n) => String(n).padStart(2, '0');
  const [py, pm] = m === 1 ? [y - 1, 12] : [y, m - 1];
  const diasNoPassado = new Date(Date.UTC(y, m - 1, 0)).getUTCDate();
  const meiaNoite = inicioDoDiaLocal(dia);
  const diaPassado = `${py}-${p2(pm)}-${p2(Math.min(d, diasNoPassado))}`;
  const [iniDiaPassado, fimDiaPassado] = limitesDoDiaLocal(diaPassado);
  return {
    iniMes: inicioDoDiaLocal(`${y}-${p2(m)}-01`),
    iniPassado: inicioDoDiaLocal(`${py}-${p2(pm)}-01`),
    fimPassado: new Date(Date.parse(iniDiaPassado) + (agora - Date.parse(meiaNoite))).toISOString(),
    fimDiaPassado,
    meiaNoite,
  };
}

/**
 * Dia (AAAA-MM-DD) de um momento, no fuso da operação. Data que já vem pronta passa igual.
 * Cortar o ISO em UTC (created_at.slice(0, 10)) joga para o dia seguinte das 21h à meia-noite de Brasília.
 */
export function localDay(value) {
  if (value == null || value === '') return localDate();
  const s = String(value);
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? s.slice(0, 10) : localDate(d);
}

export function uid(prefix = 'id') {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

export function seedDefaults() {
  if (!getSetting('mcp_token')) {
    setSetting('mcp_token', 'zfw_' + crypto.randomBytes(20).toString('hex'));
  }
  if (!getSetting('ai_config')) {
    setSetting('ai_config', {
      provider: 'openai',
      model: 'gpt-5-mini',
      apiKey: '',
      baseUrl: '',
      autoReply: true,
      autoDossier: true,
    });
  }
  if (!getSetting('active_packs')) {
    setSetting('active_packs', ['advogado', 'nutricionista', 'agencia', 'loja', 'imobiliaria', 'infoprodutor']);
  }
  if (!getSetting('workspace_profile')) {
    setSetting('workspace_profile', {
      businessName: '我的公司',
      ownerName: '我',
      defaultMeetBase: 'https://meet.google.com/new',
      tone: '专业、直接、亲切的简体中文',
    });
  }
  if (!getSetting('commercial_stages')) {
    setSetting('commercial_stages', [
      { id: 'novo', label: '新线索' },
      { id: 'qualificacao', label: '分析中' },
      { id: 'proposta', label: '提案' },
      { id: 'reuniao', label: '会议' },
      { id: 'fechado', label: '已成交' },
    ]);
  }
  if (!getSetting('operational_stages')) {
    setSetting('operational_stages', [
      { id: 'recebido', label: '已接单' },
      { id: 'preparo', label: '进行中' },
      { id: 'entrega', label: '待发货' },
      { id: 'concluido', label: '已完成' },
    ]);
  }

  // Seed default agents if empty
  const agentCount = db.prepare('SELECT COUNT(*) as c FROM agents').get().c;
  if (agentCount === 0) {
    const now = new Date().toISOString();
    const defaultAgents = [
      {
        id: 'ag_sdr',
        name: 'Clara · 分诊与 SDR',
        role: 'sdr',
        niche: 'geral',
        system_prompt:
          '你在 WhatsApp 上进行首次接待，富有同理心且简明扼要。每次最多提 1 个问题，了解客户的真实痛点、紧急程度和预算。更新客户档案并推荐目录中最合适的商品。',
        tools: ['update_dossier', 'match_product', 'schedule_meet'],
      },
      {
        id: 'ag_closer',
        name: 'Marcos · 报价与提案',
        role: 'closer',
        niche: 'geral',
        system_prompt:
          '你分析客户档案和商品目录/库存，量身定制一份提案，说明如何解决其具体痛点，并推动成交或安排 Meet 会议。',
        tools: ['match_product', 'create_proposal', 'check_stock'],
      },
      {
        id: 'ag_followup',
        name: 'Lia · 跟进与营销',
        role: 'followup',
        niche: 'geral',
        system_prompt:
          '你基于档案中的真实上下文进行智能跟进（绝不说“你怎么不回了”）。带来与客户需求相关的有用信息、社会证明或特别优惠。',
        tools: ['read_dossier', 'send_campaign'],
      },
      {
        id: 'ag_adv',
        name: 'Dr. AI · 分诊与 DataJud',
        role: 'niche',
        niche: 'advogado',
        system_prompt:
          '你接待律师事务所的客户，整理事实以便律师了解案情概要（不给出定论性意见，也不承诺胜诉），并查询 DataJud CNJ 的案件进展，用两行通俗的话解释法律术语。',
        tools: ['datajud_lookup', 'update_dossier'],
      },
    ];
    const stmt = db.prepare(
      'INSERT INTO agents (id, name, role, niche, system_prompt, tools_json, active, created_at) VALUES (?, ?, ?, ?, ?, ?, 1, ?)'
    );
    for (const a of defaultAgents) {
      stmt.run(a.id, a.name, a.role, a.niche, a.system_prompt, JSON.stringify(a.tools), now);
    }
  }

  // Seed default visual workflow (React Flow)
  const wfCount = db.prepare('SELECT COUNT(*) as c FROM workflows').get().c;
  if (wfCount === 0) {
    const nodes = [
      { id: 'n1', type: 'default', position: { x: 40, y: 150 }, data: { label: '触发器：新的 WhatsApp 消息', kind: 'trigger', config: '通过 Baileys 收到的任意消息' } },
      { id: 'n2', type: 'default', position: { x: 310, y: 150 }, data: { label: '客户分析（动态档案）', kind: 'dossier', config: '提取痛点、预算、行业和意向' } },
      { id: 'n3', type: 'default', position: { x: 590, y: 40 }, data: { label: '分诊与 SDR 智能体', kind: 'agent', agentId: 'ag_sdr', config: '分诊并与商品目录匹配' } },
      { id: 'n4', type: 'default', position: { x: 590, y: 165 }, data: { label: '行业超能力（DataJud / 营养 / 网站）', kind: 'pack', config: '按行业执行外部查询' } },
      { id: 'n5', type: 'default', position: { x: 590, y: 290 }, data: { label: '报价与提案智能体', kind: 'agent', agentId: 'ag_closer', config: '生成个性化提案并检查库存' } },
      { id: 'n6', type: 'default', position: { x: 900, y: 100 }, data: { label: 'Google Meet 日程', kind: 'meeting', config: '建议时间并生成会议链接' } },
      { id: 'n7', type: 'default', position: { x: 900, y: 245 }, data: { label: '跟进智能体（24 小时）', kind: 'followup', agentId: 'ag_followup', config: '基于档案重新发起对话' } },
    ];
    const edges = [
      { id: 'e1-2', source: 'n1', target: 'n2', animated: true },
      { id: 'e2-3', source: 'n2', target: 'n3', label: '新线索', animated: true },
      { id: 'e2-4', source: 'n2', target: 'n4', label: '案件编号 / URL / 问诊', animated: true },
      { id: 'e2-5', source: 'n2', target: 'n5', label: '询问价格 / 提案', animated: true },
      { id: 'e3-6', source: 'n3', target: 'n6', label: '符合条件' },
      { id: 'e5-7', source: 'n5', target: 'n7', label: '无回复' },
    ];
    db.prepare(
      'INSERT INTO workflows (id, name, description, nodes_json, edges_json, active, updated_at) VALUES (?, ?, ?, ?, ?, 1, ?)'
    ).run(
      'wf_main',
      '主流程 · 从接待到成交',
      '在 WhatsApp 上接收消息，分析客户，调用行业包，发送提案并预约 Meet。',
      JSON.stringify(nodes),
      JSON.stringify(edges),
      new Date().toISOString()
    );
  }

  // Clientes, produtos, pedidos e despesas de exemplo só na unidade principal:
  // unidade nova da rede nasce limpa (e não suja o mapa com clientes de mentira).
  if (!ehUnidadePrincipal()) return;

  // Seed example products (clearly labeled as examples)
  const prodCount = db.prepare('SELECT COUNT(*) as c FROM products').get().c;
  if (prodCount === 0) {
    const now = new Date().toISOString();
    const prods = [
      ['prod_site', '高转化落地页', '代理 / 网站', 1990, -1, '量身定制、快速且集成 WhatsApp 的网站。', '适合因缺少专业网站而流失客户的商家。'],
      ['prod_nutri', '季度营养管理套餐', '营养师', 750, -1, '3 次问诊 + 个性化饮食计划 + WhatsApp 支持。', '适合追求持续性和可持续效果的人。'],
      ['prod_adv', '劳动 / 民事诉讼咨询', '法律', 2500, -1, '完整文件分析 + 透明进度跟进。', '人性化服务，通过 WhatsApp 清晰同步进展。'],
      ['prod_kit', '商业自动化套装（示例库存）', '零售 / 商品', 497, 18, '带实时库存管理的示例实物/数字商品。', '现货，立即发货。'],
    ];
    const stmt = db.prepare(
      'INSERT INTO products (id, name, category, price, stock, description, pitch, active, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)'
    );
    for (const p of prods) stmt.run(...p, now);
  }

  // Seed 2 example contacts so user sees Dossiê Vivo immediately on first open
  const contactCount = db.prepare('SELECT COUNT(*) as c FROM contacts').get().c;
  if (contactCount === 0) {
    const now = new Date().toISOString();
    const c1 = 'cnt_demo1';
    const c2 = 'cnt_demo2';
    db.prepare(
      'INSERT INTO contacts (id, name, phone, stage, niche, deal_value, dossier_json, recommended_product_id, last_message_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(
      c1,
      '张明（示例）',
      '5511999990001',
      'qualificacao',
      'agencia',
      1990,
      JSON.stringify({
        summary: '美容诊所老板想重做网站，因为现有网站在手机上转化不佳。',
        pain: '4G 网络下网站很慢，且没有明显的 WhatsApp 按钮',
        budget: '最高 ¥ 2.500',
        urgency: '高（想在下周上线推广活动）',
        nextStep: '发送落地页提案 + 预约 15 分钟 Meet 会议',
        tags: ['高意向', '网站', '诊所'],
      }),
      'prod_site',
      now,
      now
    );
    db.prepare(
      'INSERT INTO messages (id, contact_id, sender, agent_name, body, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(uid('msg'), c1, 'client', null, '你好！看到你们的作品，我的诊所需要一个新网站，现在的网站在手机上太难看了。', now);
    db.prepare(
      'INSERT INTO messages (id, contact_id, sender, agent_name, body, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(uid('msg'), c1, 'ai', 'Clara · 分诊与 SDR', '你好，张明！没问题——为了给您发送最合适的方案，您希望重点实现直接在 WhatsApp 上预约，并且有理想的上线时间吗？', now);

    db.prepare(
      'INSERT INTO contacts (id, name, phone, stage, niche, deal_value, dossier_json, recommended_product_id, last_message_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(
      c2,
      '李强（示例）',
      '5521988880002',
      'proposta',
      'advogado',
      2500,
      JSON.stringify({
        summary: '客户想了解劳动诉讼进展，并确认是否可以上诉。',
        pain: '不清楚案件最新动态',
        budget: '待确认',
        urgency: '中',
        nextStep: '在 DataJud 查询 CNJ 编号并解读最新进展',
        tags: ['法律', 'datajud'],
      }),
      'prod_adv',
      now,
      now
    );
    db.prepare(
      'INSERT INTO messages (id, contact_id, sender, agent_name, body, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(uid('msg'), c2, 'client', null, '律师，我这周案件有什么新进展吗？我不明白“conclusos”那个术语是什么意思。', now);
  }

  // Seed 1 example supplier, 1 operational order and 1 expense so user sees Caixa & Operação alive
  const supCount = db.prepare('SELECT COUNT(*) as c FROM suppliers').get().c;
  if (supCount === 0) {
    const now = new Date().toISOString();
    db.prepare('INSERT INTO suppliers (id, name, phone, category, notes, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(
      'sup_demo1',
      '中央经销商（示例）',
      '5511977770001',
      '原料与包装',
      '当天 22:00 前的订单次日送达。',
      now
    );
    db.prepare("UPDATE products SET min_stock = 5, supplier_id = 'sup_demo1' WHERE id = 'prod_kit'").run();
  }

  const ordCount = db.prepare('SELECT COUNT(*) as c FROM orders').get().c;
  if (ordCount === 0) {
    const now = new Date().toISOString();
    db.prepare(
      'INSERT INTO orders (id, contact_id, customer_name, product_id, item_name, quantity, total_amount, op_stage, notes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).run('ord_demo1', 'cnt_demo1', '张明（示例）', 'prod_kit', '商业自动化套装（示例库存）', 2, 994, 'preparo', '今天优先发货', now);
  }

  const expCount = db.prepare('SELECT COUNT(*) as c FROM expenses').get().c;
  if (expCount === 0) {
    const now = new Date().toISOString();
    db.prepare('INSERT INTO expenses (id, title, category, amount, created_at) VALUES (?, ?, ?, ?, ?)').run(
      'exp_demo1',
      '本班次 5 名配送员（示例）',
      '配送员',
      175,
      now
    );
  }
}

aoAbrirUnidade(seedDefaults);
