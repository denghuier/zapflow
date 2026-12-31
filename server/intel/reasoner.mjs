/**
 * Reasoning Engine 2.0 — interpret → plan → tools → analyze → gap-fill → evidence → answer.
 * Sem BYOK: plano local + execução multi-round. Com BYOK: plano LLM JSON; fallback local.
 * BYOK nunca obrigatório para CRM.
 */
import { callBYOK, resolveConsultAiConfig, formatFriendlyAiError } from '../ai.mjs';
import { listToolDefs, runTool, TOOL_DEFS, getToolDef } from './tool-registry.mjs';
import { rankToolsByQuery } from './embeddings-local.mjs';
import {
  groundContext,
  followUpSlots,
  buildInvestigationFocus,
} from './session-context.mjs';
import { mentionedAgents, agentRoster } from './ops-intel.mjs';
import { resolveComparePeriods } from './periods.mjs';

const BUDGET = {
  maxRounds: 3,
  maxStepsPerRound: 8,
  maxToolCalls: 14,
  timeoutMs: 28000,
};

function lines(...parts) {
  return parts.filter((p) => p != null && String(p).trim() !== '').join('\n');
}

function fold(s) {
  return String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '');
}

function extractNameHint(question) {
  const l = fold(question);
  const m =
    l.match(
      /(?:como (?:ta|tá|esta|está|anda|vai)|ficha|jornada|investigue|investigar|sobre|e a|e o|cad[eê]|status d[aeo]|situacao d[aeo]|situação d[aeo])\s+(?:a |o |as |os |da |do )?(.+)$/
    ) ||
    l.match(/^(?:quem e|quem é)\s+(?:a |o )?(.+)$/) ||
    l.match(/\b([A-ZÁÉÍÓÚÂÊÔÃÕ][\wÁÉÍÓÚÂÊÔÃÕáéíóúâêôãõç]+(?:\s+[A-ZÁÉÍÓÚÂÊÔÃÕ][\wÁÉÍÓÚÂÊÔÃÕáéíóúâêôãõç]+){0,3})\b/);
  if (!m?.[1]) return '';
  return String(m[1])
    .replace(/[?!.]+$/g, '')
    .replace(/^(?:a |o |as |os |da |do |de )+/i, '')
    .trim();
}

function extractDays(question, fallback = 5) {
  const l = fold(question);
  const m = l.match(/\b(\d+)\s*dias?\b/);
  if (m) return Number(m[1]);
  const words = {
    um: 1,
    dois: 2,
    tres: 3,
    três: 3,
    quatro: 4,
    cinco: 5,
    seis: 6,
    sete: 7,
    oito: 8,
    nove: 9,
    dez: 10,
    quinze: 15,
    trinta: 30,
  };
  for (const [w, n] of Object.entries(words)) {
    if (new RegExp(`\\b${w}\\s*dias?\\b`).test(l)) return n;
  }
  return fallback;
}

function extractSourceHint(question) {
  const l = fold(question);
  if (/\b(instagram|insta|\big\b)\b/.test(l)) return 'instagram';
  if (/\b(facebook|meta|fb)\b/.test(l)) return 'facebook';
  if (/\b(google|ads|gclid)\b/.test(l)) return 'google';
  if (/\b(whatsapp|zap)\b/.test(l) && /\b(origem|vieram|veio|campanha)\b/.test(l)) return 'whatsapp';
  return '';
}

function extractAgentHint(question) {
  const m = String(question).match(
    /\b(?:pela|pelo|com (?:a |o )?|atendid[oa]s? (?:pela|pelo|por)|desempenho d[aeo]|msgs? d[aeo]|mensagens? d[aeo]|agente\s+)\s*([A-ZÁÉÍÓÚÂÊÔÃÕ][\wÁÉÍÓÚÂÊÔÃÕáéíóúâêôãõç]+)/i
  );
  if (m?.[1]) return String(m[1]).trim();
  const known = String(question).match(/\b(Lia|Clara)\b/);
  return known?.[1] || '';
}

/** Par agente × contato ("Lia com a Mariana", "Lia × Mariana"). */
function extractAgentContactPair(question) {
  const raw = String(question || '');
  const m =
    raw.match(
      /\b([A-ZÁÉÍÓÚÂÊÔÃÕ][\wÁÉÍÓÚÂÊÔÃÕáéíóúâêôãõç]+)\s*(?:×|x|\bcom\b|\be\b|\bvs\b|\bversus\b)\s*(?:a |o )?([A-ZÁÉÍÓÚÂÊÔÃÕ][\wÁÉÍÓÚÂÊÔÃÕáéíóúâêôãõç]+)/i
    ) ||
    raw.match(
      /\bo que a\s+([A-ZÁÉÍÓÚÂÊÔÃÕ][\wÁÉÍÓÚÂÊÔÃÕáéíóúâêôãõç]+)\s+(?:já\s+)?(?:falou|disse|mandou).{0,20}?\b(?:com|pra|para)\s+(?:a |o )?([A-ZÁÉÍÓÚÂÊÔÃÕ][\wÁÉÍÓÚÂÊÔÃÕáéíóúâêôãõç]+)/i
    );
  if (!m) return null;
  return { agent: m[1], contact: m[2] };
}

export function isCrmish(question) {
  const l = fold(question);
  return (
    /\b(lead|leads|cliente|clientes|funil|pipeline|campanha|campanhas|utm|pedido|conversa|whatsapp|inbox|agente|atencao|atenção|obje[cç]|abandon|negoci|fernanda|mariana|contato|crm|oportun|vendas?|proposta|instagram|analise|análise|operacao|operação|aprend|agenda|reuni|compromisso|tracking|rastre|deal|origem|recuper|perdendo|convert|jornada|investig|plano de acao|plano de ação|dinheiro|roas|cpa|cpl|cpc|trafego|tráfego|anuncio|anúncio|palavra-chave|palavras-chave|relatorio|relatório|atribuicao|atribuição|coorte|orcamento|orçamento|divergencia|divergência|vazamento|desperdicio|desperdício|google ads|meta ads)\b/.test(
      l
    ) || /como (ta|tá|esta|está)/.test(l)
  );
}

function isAutonomousOps(l) {
  return (
    /\binvestig\w*\s+(minha\s+)?(opera|comercial|crm)/.test(l) ||
    /\bonde (estou|to|tô) perdendo/.test(l) ||
    /\bpor que .{0,40}nao (estao|estão) convert/.test(l) ||
    /\boportunidades?\s+(posso\s+)?recuper/.test(l) ||
    /\banalise?\s+meus\s+agentes/.test(l) ||
    /\bplano de acao\b|\bplano de ação\b/.test(l) ||
    /\bdescubra onde\b|\braio-?x da opera/.test(l) ||
    /\binvestigue minha opera/.test(l)
  );
}

/** Pergunta específica demais para dump genérico de funil. */
function isSpecificCrmQuestion(l, goals) {
  return (
    goals.some((g) =>
      [
        'meetings',
        'tracking',
        'utm_contact',
        'agent_messages',
        'period_compare',
        'campaign_agent_orders',
        'followup_focus',
        'origin_funnel',
        'without_purchase',
        'ops_autonomous',
        'agent_intel',
        'compare_agents',
        'journey',
        'recovery',
        'purchase_intent',
      ].includes(g)
    ) ||
    /\b(utm|utms|tracking|agenda|reuni|compromisso|lia|origem d|deal|jornada|recuper)\b/.test(l)
  );
}

function isExternalLookup(question) {
  const l = fold(question);
  const digits = String(question).replace(/\D/g, '');
  if (digits.length === 14 || digits.length === 8) return true;
  if (/\b(cnpj|cep|dominio|domínio|processo|datajud|cotacao|cotação|dolar|dólar)\b/.test(l)) return true;
  if (/\b[a-z0-9-]+\.(com|com\.br|io|net|org)\b/.test(l)) return true;
  return false;
}

/** Interpretação semântica local (LLM opcional no plan). */
export function interpret(question, context = null) {
  const l = fold(question);
  const candidatePair = extractAgentContactPair(question);
  const pair = candidatePair && mentionedAgents(candidatePair.agent).length ? candidatePair : null;
  const focusId =
    context?.entities?.contactId ||
    context?.matches?.[0]?.id ||
    context?.investigationFocus?.contactId ||
    null;
  const focusName =
    context?.entities?.name ||
    context?.matches?.[0]?.name ||
    context?.investigationFocus?.focusName ||
    '';
  let nameHint =
    extractNameHint(question) ||
    (context?.followUp ? focusName : '') ||
    '';
  // Em follow-up de métrica, não tratar "deal value" como nome
  if (context?.followUp && /\b(deal|origem|utm|valor|stage)\b/.test(l)) {
    nameHint = focusName;
  }
  const source = extractSourceHint(question) || context?.investigationFocus?.filters?.source || '';
  let agent = extractAgentHint(question) || pair?.agent || context?.investigationFocus?.agentHint || '';
  const contactFromPair = pair?.contact || '';
  if (contactFromPair) nameHint = contactFromPair;
  const days = extractDays(question, /\bparad|sem resposta|esquec/.test(l) ? 5 : 7);
  const periods = resolveComparePeriods(question);

  const named = mentionedAgents(question);
  if (named.length===1) agent=named[0].name;
  const prior = context?.investigationFocus;
  const agentFollow = context?.followUp && prior?.agentIds?.length && !named.length &&
    /\b(delas?|deles?|essas?|esses?|isso|plano|conversas?|oportunidades?|instrucoes|periodo|ontem|semana|mes)\b/.test(l);
  const team = /\bagentes?\b/.test(l) && /analis|compar|melhor|instruc|perd|oportun|atend|objec|comport/.test(l) && !/campanh/.test(l);
  const namedReview = named.length && /compar|diferent|instruc|comport|entend|melhor|desempenho|oportun|repet|qualidade|objec|analise/.test(l) && !/campanh/.test(l);
  if (namedReview && named.length===1 && /compar|diferent|versus|\bvs\b/.test(l) && pair && !mentionedAgents(pair.contact).length && !/mes|semana|dia|ontem/.test(pair.contact)) {
    return {question,goals:['compare_agents'],requiredSlots:[],unresolved:pair.contact};
  }
  if (namedReview || team || agentFollow) {
    const agentIds = named.length ? named.map(a=>a.id) : agentFollow ? prior.agentIds : agentRoster().map(a=>a.id);
    const window = periods?.current || (/\bontem\b/.test(l) ? resolveComparePeriods('hoje vs ontem').previous : /\bhoje\b/.test(l) ? resolveComparePeriods('hoje vs ontem').current : agentFollow ? prior.window : null);
    const tool = agentIds.length === 1 ? 'agent_intel' : 'compare_agents';
    return {question, agentIds, window, priorWindow:periods && /antes.+depois|anterior|passad|ontem.*hoje|hoje.*ontem/.test(l)?periods.previous:null, goals:[tool], requiredSlots:[tool], specific:true, agent:agentIds[0]};
  }
  const commercialSignal = /intencao|sinais? de compra|quer(?:em)? (?:comprar|fechar)|demonstrar\w* interesse/.test(l);
  const mismatch = /(?:status|stage|estagio|cadastro).*(?:difer|contrad|comport)|(?:comport|contrad|difer).*(?:status|stage|estagio|cadastro)/.test(l);
  const qualified = /campanh/.test(l) && /qualific|intencao/.test(l);
  if (commercialSignal || mismatch || qualified) {
    const mode = mismatch ? 'mismatch' : qualified ? 'qualified' : /sem (?:retorno|resposta|acompanhamento|continuidade)|nao (?:receb|tiver|foram atend)/.test(l) ? 'unanswered' : 'all';
    return {question,goals:['purchase_intent'],requiredSlots:['purchase_intent_scan'],mode,window:periods?.current};
  }
  const goals = [];
  const requiredSlots = [];

  if (context?.followUp && focusId) {
    goals.push('followup_focus');
    requiredSlots.push('get_client_context');
    for (const s of followUpSlots(question, context.investigationFocus || { contactId: focusId })) {
      if (s === 'origin' || s === 'deal_value' || s === 'stage' || s === 'client_status') {
        requiredSlots.push('get_client_context');
      }
      if (s === 'messages') requiredSlots.push('agent_contact_messages');
      if (s === 'compare_entity') requiredSlots.push('resolve_entity');
    }
  }

  if (/\b(agenda|reuni\w*|compromisso|marcar reun\w*)/.test(l)) {
    goals.push('meetings');
    requiredSlots.push('list_meetings');
  }
  if (/\b(tracking|rastre|zf[_-]?click|utm click|cliques? de rastre)/.test(l)) {
    goals.push('tracking');
    requiredSlots.push('tracking_stats');
  }
  if (
    /\butms?\b/.test(l) &&
    (nameHint || focusName || /\b(fernanda|mariana|contato|lead|cliente)\b/.test(l))
  ) {
    goals.push('utm_contact');
    requiredSlots.push('search_contacts', 'get_client_context');
  }
  // "UTMs da X" / "origem da X" — extrai nome após da/do
  if (!nameHint && /\b(?:utm|origem|ficha|deal)\w*\s+d[aeo]\s+(.+)$/i.test(question)) {
    const nm = question.match(/\b(?:utm|origem|ficha|deal)\w*\s+d[aeo]\s+(.+)$/i)?.[1];
    if (nm) {
      nameHint = String(nm).replace(/[?!.]+$/g, '').trim();
      if (!goals.includes('utm_contact') && /\butm|origem/.test(l)) {
        goals.push('utm_contact');
        requiredSlots.push('search_contacts', 'get_client_context');
      }
      if (!goals.includes('client_status') && /\bficha|deal/.test(l)) {
        goals.push('client_status');
        requiredSlots.push('get_client_context');
      }
    }
  }
  if (pair || (agent && nameHint && agent.toLowerCase() !== fold(nameHint).split(/\s+/)[0])) {
    if (/\b(falou|disse|mensagem|atend|compar|desempenho|com a|com o|×|vs)\b/.test(l) || pair) {
      goals.push('agent_messages');
      requiredSlots.push('resolve_entity', 'agent_contact_messages');
    }
  }
  if (agent && /\b(desempenho|performance|converteu|atendeu)\b/.test(l)) {
    goals.push('agent_perf');
    requiredSlots.push('agent_performance');
  }
  if (periods && !isAutonomousOps(l)) {
    goals.push('period_compare');
    requiredSlots.push('compare_periods');
  }
  if (
    /\bcampanha/.test(l) &&
    /\b(agente|pedido|lia|cruz)/.test(l)
  ) {
    goals.push('campaign_agent_orders');
    requiredSlots.push('campaign_agent_orders');
  }

  if (isAutonomousOps(l) || /\b(leads?|clientes?)\b.*nao conver|perdendo vendas|problemas? comercia|receita.*explor|investig.*campanh/.test(l)) {
    goals.push('ops_autonomous');
    requiredSlots.push('investigate_operation');
  }
  if (/\b(recuper|reativar|follow-?up hoje|oportunidades posso)\b/.test(l)) {
    goals.push('recovery');
    requiredSlots.push('recovery_opportunities');
  }
  if (/\b(intencao|intenção|quer(em)? comprar|sinais? de compra)\b/.test(l)) {
    goals.push('purchase_intent');
    requiredSlots.push('purchase_intent_scan');
  }
  if (/\bjornada\b|\btrajetoria\b|\btrajetória\b|\bhistorico (completo|do lead|do contato)\b|\bhistórico (completo|do lead|do contato)\b/.test(l)) {
    goals.push('journey');
    requiredSlots.push('contact_journey');
  }
  if (/\b(analise|análise|audite|desempenho|melhorar).{0,40}\bagente/.test(l) || /\bo que (a |o )?\w+ faz diferente/.test(l)) {
    if (pair) {
      goals.push('compare_agents');
      requiredSlots.push('compare_agents', 'resolve_entity');
    } else if (agent) {
      goals.push('agent_intel');
      requiredSlots.push('agent_intel');
    }
  }
  if (pair && /\b(diferente|compar|vs|versus|×)\b/.test(l)) {
    goals.push('compare_agents');
    requiredSlots.push('compare_agents');
  }

  if (/\b(situacao|situação|como (ta|tá|esta|está)|ficha|jornada)\b/.test(l) && (nameHint || focusId)) {
    goals.push('client_status');
    requiredSlots.push('get_client_context');
  }
  if (source || (/\b(vieram|origem|campanha)\b/.test(l) && !goals.includes('utm_contact'))) {
    goals.push('origin_funnel');
    requiredSlots.push('crm_origin_funnel');
  }
  if (/\b(proposta|orcamento|orçamento)\b/.test(l) && /\b(nao|não|sem|responder|resposta)\b/.test(l)) {
    goals.push('proposals_no_reply');
    requiredSlots.push('proposals_no_reply');
  }
  if (/\b(campanha|utm)\b/.test(l) && /\b(venda|comprou|melhor|mais|gerou)\b/.test(l)) {
    goals.push('campaign_sales');
    requiredSlots.push('campaign_stats');
  }
  if (/\bobjec/.test(l)) {
    goals.push('objections');
    requiredSlots.push('objection_stats');
  }
  if (/\b(parad|sem resposta|cinco dias|5 dias|\d+\s*dias)\b/.test(l) && !periods) {
    goals.push('stale');
    requiredSlots.push('stale_leads');
  }
  if (/\b(tempo de resposta|resposta.*(convers|fech)|relacao|relação)\b/.test(l)) {
    goals.push('response_conversion');
    requiredSlots.push('response_vs_conversion');
  }
  if (/\b(oportun|perdendo|deixando passar)\b/.test(l)) {
    goals.push('opportunities');
    requiredSlots.push('open_opportunities');
  }
  if (/\b(aprend|ultimas conversas|últimas conversas|padrao|padrão)\b/.test(l)) {
    goals.push('learnings');
    requiredSlots.push('conversation_learnings');
  }
  if (
    /\b(analise completa|análise completa|analiza|opera[cç][aã]o|diagnost|visão 360|visao 360)\b/.test(l)
  ) {
    if (periods) return {question,periods,goals:['ops_autonomous'],requiredSlots:['investigate_operation']};
    goals.push('full_ops');
    requiredSlots.push('operation_diagnosis');
  }
  if (/\b(nao compr|não compr|ainda nao|ainda não)\b/.test(l)) {
    goals.push('without_purchase');
    requiredSlots.push('crm_origin_funnel');
  }
  if (!goals.length && isCrmish(question)) {
    goals.push('crm_explore');
    requiredSlots.push('ops_snapshot');
  }
  if (isExternalLookup(question)) {
    goals.push('external_api');
    requiredSlots.push('list_public_apis');
  }

  const needsClarification =
    Boolean(context?.followUp) &&
    !focusId &&
    /\b(dela|dele|deles|deal|origem)\b/.test(l);

  return {
    question,
    nameHint,
    source,
    agent,
    contactFromPair,
    days,
    goals,
    requiredSlots: [...new Set(requiredSlots)],
    periods,
    needsClarification,
    followUpRef: Boolean(context?.followUp || context?.entities || context?.matches?.length),
    focusId,
    focusName,
    entities: context?.entities || null,
    specific: false,
  };
}

function pushUnique(steps, step) {
  if (!step?.tool) return;
  if (steps.some((s) => s.tool === step.tool && JSON.stringify(s.args) === JSON.stringify(step.args || {}))) {
    return;
  }
  if (steps.filter((s) => s.tool === step.tool).length >= 2) return;
  steps.push({ tool: step.tool, args: step.args || {} });
}

function pairSafe(question) {
  const p = extractAgentContactPair(question);
  return { a: p?.agent || '', b: p?.contact || '' };
}

function argsForTool(tool, i, question, context, round = 1) {
  const nameHint = i.nameHint;
  const focusId = i.focusId || context?.entities?.contactId || context?.matches?.[0]?.id;
  switch (tool) {
    case 'hybrid_retrieve':
      return { q: question, limit: 8 };
    case 'get_client_context':
      return focusId ? { contactId: focusId } : nameHint ? { name: nameHint } : {};
    case 'search_contacts':
      return { q: nameHint || question, limit: 5 };
    case 'list_meetings':
      return { contactId: focusId || null, contactName: nameHint || '', limit: 30 };
    case 'tracking_stats':
      return { contactId: focusId || null, limit: 30 };
    case 'resolve_entity':
      return { name: i.agent || nameHint || '' };
    case 'agent_contact_messages':
      return {
        agent: i.agent || '',
        contactName: i.contactFromPair || nameHint || '',
        contactId: focusId || '',
        limit: 20,
      };
    case 'agent_performance':
      return { agent: i.agent || nameHint || '', limit: 20 };
    case 'compare_periods':
      return { question };
    case 'campaign_agent_orders':
      return { agent: i.agent || '', limit: 20 };
    case 'investigate_operation':
      return { question, periods:i.periods };
    case 'recovery_opportunities':
      return { days: i.days || 5, limit: 15 };
    case 'purchase_intent_scan':
      return { limit: 80, mode:i.mode, window:i.window };
    case 'contact_journey':
      return focusId ? { contactId: focusId } : { name: nameHint || i.focusName || '' };
    case 'agent_intel':
      return { agent:i.agentIds?.[0] || i.agent || nameHint, window:i.window, priorWindow:i.priorWindow };
    case 'compare_agents':
      return {
        agents:i.agentIds, window:i.window, priorWindow:i.priorWindow,
        agentA: i.agent || i.contactFromPair || pairSafe(question).a,
        agentB: pairSafe(question).b || nameHint || '',
      };
    case 'crm_origin_funnel':
      return {
        source: i.source || '',
        agent: i.agent || '',
        withoutPurchase:
          i.goals.includes('without_purchase') ||
          /\bnao compr|não compr|ainda nao|ainda não\b/.test(fold(question)),
        limit: 30,
      };
    case 'stale_leads':
      return { days: i.days, limit: 15 };
    case 'campaign_stats':
      return { limit: 12 };
    case 'top_buyers':
      return { limit: 8 };
    case 'objection_stats':
      return {};
    case 'search_messages':
      return round === 1
        ? { q: i.agent ? i.agent : 'caro OR depois OR pensar OR preço', limit: 12 }
        : { q: question.slice(0, 80), limit: 12 };
    case 'ops_snapshot':
      return {};
    case 'list_public_apis':
      return { q: question, limit: 8 };
    case 'conversation_learnings':
    case 'list_learnings':
      return { q: question, limit: 8 };
    case 'operation_diagnosis':
      return {};
    case 'open_opportunities':
      return { limit: 20 };
    case 'proposals_no_reply':
      return { days: i.days, limit: 20 };
    case 'response_vs_conversion':
      return { sample: 80 };
    case 'graph_neighbors':
      return { q: nameHint || '', limit: 40 };
    default:
      return {};
  }
}

/**
 * Plano magro na 1ª rodada (só slots obrigatórios).
 * round>=2 preenche lacunas sem dump genérico.
 */
export function planLocal(question, context, interp = null, { round = 1, missingSlots = [] } = {}) {
  const i = interp || interpret(question, context);
  const l = fold(question);
  const steps = [];
  i.specific = isSpecificCrmQuestion(l, i.goals);

  const report = question.match(/\brelat[oó]rio (imp_[a-z0-9]+)\b/i);
  if (report) {
    i.requiredSlots = ['imported_report_search'];
    i.specific = true;
    return [{tool:'imported_report_search',args:{reportId:report[1]}}];
  }
  const focus = question.match(/\bcampanha (cmp_[a-z0-9]+)\b/i);
  if (focus && /investigue|investigar|explicar|explique|vazamento/i.test(question)) {
    const campaignId = focus[1];
    const model = question.match(/modelo (first_touch|last_touch|last_paid|last_non_direct|linear|time_decay|assisted|manual)\b/i)?.[1];
    const windowDays = Number(question.match(/(\d+) dias/i)?.[1]) || 30;
    i.requiredSlots = ['get_campaign_context'];
    i.specific = true;
    return [{tool:'get_campaign_context', args:{campaignId, model, windowDays}},
      {tool:'revenue_leakage', args:{campaignId}}];
  }

  const slotList =
    round === 1
      ? i.requiredSlots || []
      : missingSlots.length
        ? missingSlots
        : i.requiredSlots || [];

  for (const tool of slotList) {
    pushUnique(steps, { tool, args: argsForTool(tool, i, question, context, round) });
  }

  // 1ª rodada: no máximo hybrid leve se não for específico demais
  if (round === 1 && !i.specific && !steps.some((s) => s.tool === 'hybrid_retrieve')) {
    pushUnique(steps, { tool: 'hybrid_retrieve', args: { q: question, limit: 8 } });
  }

  if (round === 1 && i.goals.includes('full_ops')) {
    pushUnique(steps, { tool: 'operation_diagnosis', args: {} });
  }

  if (round === 1 && i.goals.includes('client_status') && !slotList.includes('get_client_context')) {
    const focusId = i.focusId;
    if (focusId) pushUnique(steps, { tool: 'get_client_context', args: { contactId: focusId } });
    else if (i.nameHint) {
      pushUnique(steps, { tool: 'search_contacts', args: { q: i.nameHint, limit: 5 } });
      pushUnique(steps, { tool: 'get_client_context', args: { name: i.nameHint } });
    }
  }

  if (round === 1 && (i.goals.includes('origin_funnel') || i.goals.includes('without_purchase'))) {
    pushUnique(steps, {
      tool: 'crm_origin_funnel',
      args: argsForTool('crm_origin_funnel', i, question, context, round),
    });
  }

  if (round === 1 && i.goals.includes('campaign_sales')) {
    pushUnique(steps, { tool: 'campaign_stats', args: { limit: 12 } });
    pushUnique(steps, { tool: 'search_campaigns', args: {} });
    if (!i.specific) pushUnique(steps, { tool: 'top_buyers', args: { limit: 8 } });
  }

  // Rastreamento 3.0 — Paid Media & Revenue Intelligence planning
  if (round === 1 && /\b(roas|cpa|cpl|trafego|tráfego|campanha|campanhas|google ads|meta ads|anuncio|anúncio|palavra-chave|palavras-chave|relatorio|relatório|atribuicao|atribuição|coorte|orcamento|orçamento|divergencia|divergência|vazamento|desperdicio|desperdício|saude do rastreamento)\b/.test(l)) {
    const campIdMatch = String(question).match(/\b(cmp_[a-z0-9]+)\b/i);
    if (campIdMatch) {
      pushUnique(steps, { tool: 'get_campaign_context', args: { campaignId: campIdMatch[1], model: question.match(/modelo (first_touch|last_touch|last_paid|last_non_direct|linear|time_decay|assisted|manual)\b/i)?.[1], windowDays: Number(question.match(/(\d+) dias/i)?.[1]) || 30 } });
    } else {
      pushUnique(steps, { tool: 'search_campaigns', args: {} });
    }
    if (/\b(vazamento|desperdicio|desperdício|perdendo|sem atendimento|sem acompanhamento)\b/.test(l)) {
      pushUnique(steps, { tool: 'revenue_leakage', args: { campaignId: campIdMatch?.[1] } });
    }
    if (/\b(relatorio|relatório|importad|divergencia|divergência|google informa mais)\b/.test(l)) {
      pushUnique(steps, { tool: 'imported_report_search', args: {} });
      pushUnique(steps, { tool: 'conversion_discrepancies', args: {} });
    }
    if (/\b(palavra-chave|palavras-chave|termo|anuncio|anúncio|criativo)\b/.test(l)) {
      pushUnique(steps, { tool: 'keyword_to_sale', args: { campaignId: campIdMatch?.[1] } });
    }
    if (/\b(primeira origem|ultima origem|última origem|atribuicao|atribuição|multitoque)\b/.test(l)) {
      pushUnique(steps, { tool: 'attribution_model_compare', args: {} });
    }
    if (/\b(coorte|voltam a comprar|recorrent)\b/.test(l)) {
      pushUnique(steps, { tool: 'campaign_cohort_analysis', args: {} });
    }
    if (/\b(orcamento|orçamento|simule|simulacao|simulação|redistribu)\b/.test(l)) {
      pushUnique(steps, { tool: 'budget_simulation', args: {} });
    }
    if (/\b(saude|saúde|instalacao|instalação|sdk|nao esta rastreando)\b/.test(l)) {
      pushUnique(steps, { tool: 'tracking_health', args: {} });
    }
  }

  // Financeiro 3.0 — Financial Intelligence & AI Cost Control planning
  if (
    round === 1 &&
    /\b(financeir|fluxo de caixa|contas a pagar|contas a receber|receber e .*pagar|pagar e .*receber|despesa|despesas|dre|lucro|margem|contrato|contratos|projeto|projetos|token|tokens|custo.*ia|gastei.*ia|gasto.*ia|inteligencia artificial|modelo.*consum|agente.*gast|custa cada atendimento|consulta.*cust|desperdic.*dinheiro|revisar despesa|previsao|previsão|ritmo|orcamento|orçamento|limite.*ia|contexto.*token)\b/.test(
      l
    )
  ) {
    const daysMatch = Number(String(question).match(/(\d+)\s*dias?/i)?.[1]) || 30;
    if (/\b(token|tokens|ia|inteligencia artificial|modelo|provedor|contexto|consulta.*cust|custa cada atendimento|agente.*gast)\b/.test(l)) {
      pushUnique(steps, { tool: 'ai_usage_summary', args: { days: daysMatch } });
      if (/\b(modelo|provedor)\b/.test(l)) {
        pushUnique(steps, { tool: 'ai_cost_by_model', args: { days: daysMatch } });
        pushUnique(steps, { tool: 'ai_cost_by_provider', args: { days: daysMatch } });
      }
      if (/\b(agente|atendimento|lia|clara|marcos)\b/.test(l)) {
        pushUnique(steps, { tool: 'agent_profitability', args: { days: daysMatch } });
      }
      if (/\b(consulta)\b/.test(l)) {
        pushUnique(steps, { tool: 'consultation_cost_analysis', args: { days: daysMatch } });
      }
      if (/\b(contexto)\b/.test(l)) {
        pushUnique(steps, { tool: 'ai_context_breakdown', args: { days: daysMatch } });
      }
      if (/\b(aumentou|pico|anomalia|desperdic|por que)\b/.test(l)) {
        pushUnique(steps, { tool: 'ai_cost_anomalies', args: { days: daysMatch } });
      }
    }
    if (/\b(contrato|contratos|vencem|renovacao|renovação)\b/.test(l)) {
      pushUnique(steps, { tool: 'contract_financial_status', args: {} });
    }
    if (/\b(receber|pagar|inadimpl|vencid)\b/.test(l)) {
      pushUnique(steps, { tool: 'accounts_receivable', args: {} });
      pushUnique(steps, { tool: 'accounts_payable', args: {} });
    }
    if (/\b(projeto|projetos|centro de custo|menor margem)\b/.test(l)) {
      pushUnique(steps, { tool: 'project_profitability', args: { days: 90 } });
    }
    if (/\b(campanha|google ads|meta ads|adquirir e atender|cliente.*custa)\b/.test(l)) {
      pushUnique(steps, { tool: 'campaign_profitability', args: { days: daysMatch } });
    }
    if (/\b(despesa|despesas|revisar|otimiz|desperdic.*dinheiro)\b/.test(l)) {
      pushUnique(steps, { tool: 'expense_breakdown', args: { days: daysMatch } });
      pushUnique(steps, { tool: 'cost_optimization', args: { days: daysMatch } });
    }
    if (/\b(previsao|previsão|ritmo|final do mes|final do mês)\b/.test(l)) {
      pushUnique(steps, { tool: 'financial_forecast', args: { horizonDays: daysMatch } });
      pushUnique(steps, { tool: 'budget_status', args: {} });
    }
    if (/\b(orcamento|orçamento|limite)\b/.test(l)) {
      pushUnique(steps, { tool: 'budget_status', args: {} });
    }
    if (/\b(financeir|fluxo de caixa|dre|lucro|saldo|resumo)\b/.test(l) || steps.length === 0) {
      pushUnique(steps, { tool: 'financial_snapshot', args: { days: daysMatch } });
    }
  }

  // Catálogo 3.0 — Produtos, Estoque, Composição, Reposição & Fornecedores
  if (
    round === 1 &&
    /\b(mais vendi|vendi hoje|quanto custaram os pedidos|custo dos pedidos|maior margem|baixa rentabilidade|vendem muito|comprar amanha|comprar amanhã|repor|reposicao|reposição|insumos.*acabar|acabar primeiro|estoque atual|consigo produzir|produzir|ficha tecnica|ficha técnica|melhores condicoes|melhores condições|fornecedor|fornecedores|estoque|catalogo|catálogo)\b/.test(
      l
    )
  ) {
    const isToday = /\bhoje\b/.test(l);
    const daysMatch = isToday ? 1 : Number(String(question).match(/(\d+)\s*dias?/i)?.[1]) || 30;
    if (/\b(mais vendi|vendi hoje|quanto custaram os pedidos|custo dos pedidos)\b/.test(l)) {
      pushUnique(steps, { tool: 'catalog_top_sellers', args: { days: daysMatch } });
    }
    if (/\b(maior margem|baixa rentabilidade|vendem muito)\b/.test(l)) {
      pushUnique(steps, { tool: 'catalog_margin_analysis', args: { days: Math.max(daysMatch, 30) } });
    }
    if (/\b(comprar|repor|reposicao|reposição|insumos.*acabar|acabar primeiro|estoque critico|estoque crítico)\b/.test(l)) {
      pushUnique(steps, { tool: 'catalog_restock_forecast', args: { lookbackDays: 14 } });
    }
    if (/\b(produzir|ficha tecnica|ficha técnica|composicao|composição)\b/.test(l)) {
      pushUnique(steps, { tool: 'catalog_production_capacity', args: {} });
    }
    if (/\b(fornecedor|fornecedores|melhores condicoes|melhores condições)\b/.test(l)) {
      pushUnique(steps, { tool: 'catalog_supplier_comparison', args: {} });
    }
    if (steps.length === 0) {
      pushUnique(steps, { tool: 'catalog_search', args: {} });
    }
  }

  if (round === 1 && i.goals.includes('objections')) {
    pushUnique(steps, { tool: 'objection_stats', args: {} });
  }

  if (round === 1 && i.goals.includes('stale')) {
    pushUnique(steps, { tool: 'stale_leads', args: { days: i.days, limit: 15 } });
  }

  if (
    round === 1 &&
    !i.specific &&
    /\b(visao|visão|funil|pipeline|como (estao|estão) (meus )?leads|resumo|snapshot|geral)\b/.test(l)
  ) {
    pushUnique(steps, { tool: 'ops_snapshot', args: {} });
  }

  if (round === 1 && i.goals.includes('crm_explore') && !i.specific && steps.length < 3) {
    pushUnique(steps, { tool: 'ops_snapshot', args: {} });
  }

  // NÃO completar com rank semântico em perguntas específicas (anti-dump)
  if (round === 1 && !i.specific && steps.length < 2) {
    const ranked = rankToolsByQuery(
      question,
      TOOL_DEFS.filter((t) => !t.sensitive && t.name !== 'call_public_api' && t.name !== 'ops_snapshot'),
      3
    );
    for (const t of ranked) {
      pushUnique(steps, { tool: t.name, args: argsForTool(t.name, i, question, context, round) });
    }
  }

  return steps.slice(0, round === 1 ? 5 : BUDGET.maxStepsPerRound);
}

async function planWithLlm(question, context, interp, aiConfig, fetchImpl = fetch) {
  if (!aiConfig || aiConfig.effectiveMode !== 'llm' || !aiConfig.configured) return null;
  // O planejador só lê: ferramenta que grava (marcar/remarcar/cancelar reunião) vira proposta,
  // nunca roda sozinha a partir do que o modelo decidiu.
  const defs = listToolDefs().filter(t => !t.sensitive && (t.permissions || ['read']).every((p) => p === 'read') && !['list_public_apis','call_public_api'].includes(t.name));
  const catalog = defs.map((t) => `- ${t.name}: ${t.description}`).join('\n');
  const sys = `你是 ZapFlow 咨询的规划器。只输出合法的 JSON：
{"steps":[{"tool":"name","args":{...}}]}
工具：
${catalog}
规则：涉及线索/客户时使用 CRM 工具；如果问题关于个人或 CRM，绝不要索要统一社会信用代码；最多 6 个步骤；参数保持简短；适用时使用 crm_origin_funnel / proposals_no_reply / objection_stats / operation_diagnosis / finance_summary / catalog_overview。`;
  const res = await callBYOK({
    system: sys,
    messages: [
      {
        role: 'user',
        content: lines(
          `问题：${question}`,
          `目标：${(interp?.goals || []).join(', ')}`,
          interp?.nameHint ? `名称：${interp.nameHint}` : null,
          interp?.source ? `来源：${interp.source}` : null,
          context?.entities ? `焦点：${JSON.stringify(context.entities).slice(0, 300)}` : null
        ),
      },
    ],
    maxTokens: 450,
    temperature: 0.1,
    signal: AbortSignal.timeout(8000),
    fetchImpl,
    providerOverride: aiConfig.provider,
    modelOverride: aiConfig.model,
    apiKeyOverride: aiConfig.apiKey,
    baseUrlOverride: aiConfig.baseUrl,
    telemetry: {
      module: 'consult',
      feature: 'investigation_planning',
      investigationId: context?.investigationId || null,
      contextParts: {
        system: sys,
        investigation: question,
        memory: context?.entities ? JSON.stringify(context.entities).slice(0, 300) : '',
      },
    },
  });
  if (!res.ok || !res.text) return null;
  try {
    const raw = res.text.trim().replace(/^```json\s*/i, '').replace(/```$/i, '');
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed.steps)) return null;
    return parsed.steps
      .filter((s) => s && defs.some((d) => d.name === s.tool))
      .slice(0, 6)
      .map((s) => ({ tool: s.tool, args: s.args || {} }));
  } catch {
    return null;
  }
}

async function synthesizeWithLlm(question, baseOut, traces, context, aiConfig, meta, fetchImpl = fetch) {
  if (!aiConfig || aiConfig.effectiveMode !== 'llm' || !aiConfig.configured) {
    return {
      out: baseOut,
      aiEngine: {
        mode: 'local',
        provider: null,
        providerName: '本地模式',
        model: null,
        usedLlm: false,
      },
    };
  }

  const traceDigest = (traces || [])
    .slice(0, 10)
    .map((t) => {
      const payload = t.ok ? JSON.stringify(t.data ?? {}).slice(0, 650) : `错误：${t.error || '失败'}`;
      return `[${t.tool}] (${t.ok ? 'ok' : '失败'}): ${payload}`;
    })
    .join('\n');

  const sys = [
    '你是 ZapFlow OS 的「咨询」助手——一个直连 CRM、财务、追踪、商品目录、日程和公共 API 的运营副驾。',
    '不可违背的规则：',
    '1. 用简体中文回答，直接、清晰、有分析性、自然，不绕弯子也不说套话。',
    '2. 只使用下面工具证据中存在的事实、数字、名称和结果。',
    '3. 绝不编造数字、联系人、成交、链接、余额，或失败/未查询的集成的结果。',
    '4. 如果某个工具或 API 失败或缺少数据，客观说明该限制。',
    '5. 当基于真实数据有可执行的建议时，突出明确的下一步。',
  ].join('\n');

  const userPrompt = lines(
    `操作员的问题：${question}`,
    '',
    '本地确定性摘要（可信参照）：',
    String(baseOut.answer || '').slice(0, 1800),
    '',
    'ZapFlow 工具收集到的证据：',
    traceDigest || '（没有工具返回额外数据）'
  );

  const res = await callBYOK({
    system: sys,
    messages: [{ role: 'user', content: userPrompt }],
    maxTokens: 700,
    temperature: 0.25,
    signal: AbortSignal.timeout(16000),
    fetchImpl,
    providerOverride: aiConfig.provider,
    modelOverride: aiConfig.model,
    apiKeyOverride: aiConfig.apiKey,
    baseUrlOverride: aiConfig.baseUrl,
    telemetry: {
      module: 'consult',
      feature: 'investigation_synthesis',
      contactId: context?.entities?.contactId || null,
      investigationId: context?.investigationId || null,
      toolsUsed: meta?.investigation?.toolsUsed || [],
      roundsCount: meta?.rounds || 1,
      contextParts: {
        system: sys,
        tools: traceDigest,
        user: question,
      },
    },
  });

  if (!res.ok || !res.text?.trim()) {
    return {
      out: baseOut,
      aiEngine: {
        mode: 'llm',
        provider: aiConfig.provider,
        providerName: aiConfig.providerName,
        model: aiConfig.model,
        usedLlm: false,
        fallbackReason: formatFriendlyAiError(res.error || (res.budgetBlocked ? res.error : ''), aiConfig.provider, aiConfig.model),
      },
    };
  }

  return {
    out: {
      ...baseOut,
      answer: res.text.trim(),
      sources: [
        ...(baseOut.sources || []),
        { name: `${aiConfig.providerName} · ${aiConfig.model}`, note: '基于证据的综合' },
      ],
    },
    aiEngine: {
      mode: 'llm',
      provider: aiConfig.provider,
      providerName: aiConfig.providerName,
      model: aiConfig.model,
      usedLlm: true,
      usage: res.usage || null,
      costBrl: res.telemetry?.costBrl ?? null,
    },
  };
}

function analyzeGaps(interp, traces, question, context) {
  const gaps = [];
  const ok = (name) => traces.some((t) => t.tool === name && t.ok);

  for (const slot of interp.requiredSlots || []) {
    if (!ok(slot)) {
      gaps.push({
        reason: `必需槽位：${slot}`,
        tool: slot,
        args: argsForTool(slot, interp, question, context, 2),
      });
    }
  }

  const resolved = traces.find((t) => t.tool === 'resolve_entity' && t.ok);
  if (resolved?.data?.kind === 'agent' && !ok('agent_contact_messages') && !ok('agent_performance')) {
    const ag = resolved.data.agents?.[0]?.name || interp.agent;
    gaps.push({
      reason: '已解析智能体——获取消息/表现',
      tool: interp.contactFromPair || interp.nameHint ? 'agent_contact_messages' : 'agent_performance',
      args: {
        agent: ag,
        contactName: interp.contactFromPair || interp.nameHint || '',
        limit: 20,
      },
    });
  }
  if (resolved?.data?.kind === 'contact' && !ok('get_client_context')) {
    const id = resolved.data.contacts?.[0]?.id;
    if (id) {
      gaps.push({
        reason: '名称是联系人——获取档案',
        tool: 'get_client_context',
        args: { contactId: id },
      });
    }
  }
  if (
    resolved?.data?.kind === 'ambiguous' &&
    /\b(falou|atend|mensagem|agente)\b/.test(fold(question)) &&
    !ok('agent_contact_messages')
  ) {
    gaps.push({
      reason: '有歧义——优先在会话中匹配智能体',
      tool: 'agent_contact_messages',
      args: {
        agent: resolved.data.agents?.[0]?.name || interp.agent,
        contactName: interp.contactFromPair || interp.nameHint || '',
      },
    });
  }

  const search = traces.find((t) => t.tool === 'search_contacts' && t.ok && t.data?.contacts?.[0]);
  if (search && !ok('get_client_context')) {
    gaps.push({
      reason: '补充已找到联系人的信息',
      tool: 'get_client_context',
      args: { contactId: search.data.contacts[0].id },
    });
  }

  if (interp.goals.includes('campaign_agent_orders') && !ok('campaign_agent_orders')) {
    gaps.push({
      reason: '交叉分析广告系列×智能体×订单',
      tool: 'campaign_agent_orders',
      args: { agent: interp.agent || '', limit: 20 },
    });
  }

  const seen = new Set();
  return gaps.filter((g) => {
    if (seen.has(g.tool)) return false;
    seen.add(g.tool);
    return true;
  });
}

function buildEvidence(traces) {
  const found = [];
  const calculated = [];
  const inferred = [];
  const hypotheses = [];
  const missing = [];

  for (const t of traces) {
    if (!t.ok) {
      missing.push(`${t.tool}: ${t.error || 'falhou'}`);
      continue;
    }
    const d = t.data || {};
    if (t.tool === 'get_client_context' && d.client?.contact) {
      found.push(`联系人 ${d.client.contact.name} · 阶段 ${d.client.contact.stage}`);
    }
    if (t.tool === 'search_contacts') found.push(`${d.count || 0} 个搜索结果联系人`);
    if (t.tool === 'ops_snapshot') {
      found.push(`${d.totalContacts} 个联系人 · ${d.orderCount} 个订单`);
      calculated.push(`订单收入 ¥ ${Number(d.orderSum || 0).toFixed(0)}`);
    }
    if (t.tool === 'stale_leads') found.push(`${(d.leads || []).length} 个停滞线索（${d.days} 天）`);
    if (t.tool === 'campaign_stats') found.push(`${(d.campaigns || []).length} 个聚合广告系列`);
    if (t.tool === 'crm_origin_funnel') {
      found.push(`${d.count || 0} 个符合来源筛选的线索`);
      if (d.filters?.source) found.push(`来源筛选：${d.filters.source}`);
    }
    if (t.tool === 'proposals_no_reply') found.push(`${d.count || 0} 个未获回复的提案`);
    if (t.tool === 'objection_stats') {
      found.push(`${d.totalTagged || 0} 条标记了异议的消息片段`);
      const top = d.ranked?.[0];
      if (top?.count > 0) calculated.push(`最常见异议：${top.label}（${top.count}）`);
    }
    if (t.tool === 'response_vs_conversion') {
      if (d.sampleSize >= 5) {
        calculated.push(
          `平均响应 已成交 ${d.avgResponseMinutesWon ?? '—'} 分钟 vs 未成交 ${d.avgResponseMinutesOpen ?? '—'} 分钟（n=${d.sampleSize}）`
        );
        inferred.push(d.note || '观察到的是相关性，不是因果关系。');
      } else {
        missing.push('样本不足，无法分析响应时间×转化');
      }
    }
    if (t.tool === 'open_opportunities') {
      found.push(`${(d.valuedOpen || []).length} 个有金额商机 · ${(d.stale5d || []).length} 个停滞 5 天`);
    }
    if (t.tool === 'operation_diagnosis') {
      found.push('已生成运营诊断');
      if (d.conversionRatePct != null) calculated.push(`成交率 ${d.conversionRatePct}%`);
      for (const m of d.missing || []) missing.push(`缺少 ${m} 的数据`);
    }
    if (t.tool === 'conversation_learnings' || t.tool === 'list_learnings') {
      const items = d.learnings || d.items || [];
      found.push(`已检索 ${items.length} 条学习记录`);
    }
    if (t.tool === 'hybrid_retrieve') {
      found.push(`${(d.hits || []).length} 条混合命中（fts=${d.fts} local=${d.localVector} neural=${d.apiVector}）`);
    }
    if (t.tool === 'list_meetings') {
      found.push(`${d.count || 0} 个 CRM 日程预约`);
      if (d.unavailable) missing.push(d.unavailable);
    }
    if (t.tool === 'tracking_stats') {
      found.push(`${d.count || 0} 个 tracking_clicks`);
      if (d.unavailable) missing.push(d.unavailable);
    }
    if (t.tool === 'agent_contact_messages') {
      found.push(`${d.count || 0} 条智能体×联系人消息`);
      if (d.unavailable) missing.push(d.unavailable);
    }
    if (t.tool === 'agent_performance') {
      found.push(`智能体 ${d.agent}：${d.contactsTouched || 0} 个联系人 · 订单 ¥ ${Number(d.orderRevenue || 0).toFixed(0)}`);
    }
    if (t.tool === 'compare_periods') {
      const c = d.current?.metrics || {};
      const p = d.previous?.metrics || {};
      calculated.push(
        `时段 ${d.current?.label || 'A'}：${c.contacts || 0} 个联系人 / ${c.orders || 0} 个订单`
      );
      calculated.push(
        `时段 ${d.previous?.label || 'B'}：${p.contacts || 0} 个联系人 / ${p.orders || 0} 个订单`
      );
      if (d.delta?.contacts?.pct != null) calculated.push(`Δ 联系人 ${d.delta.contacts.pct}%`);
      else if (d.delta?.contacts?.note) inferred.push(d.delta.contacts.note);
    }
    if (t.tool === 'campaign_agent_orders') {
      found.push(`${(d.campaigns || []).length} 个广告系列 · ${(d.orders || []).length} 个订单`);
      if (d.note) missing.push(d.note);
    }
    if (t.tool === 'resolve_entity') {
      found.push(`实体“${d.name}”：${d.kind}`);
    }
    if (t.tool === 'purchase_intent_scan') {
      found.push(`${d.count || 0} 个有购买意向信号的联系人`);
      if (d.contradictions?.length) {
        calculated.push(`${d.contradictions.length} 处阶段×消息矛盾`);
      }
    }
    if (t.tool === 'contact_journey' && d.ok) {
      found.push(`轨迹 ${d.contact?.name}：${(d.events || []).length} 个事件`);
      if (d.stall) inferred.push(`停滞：${d.stall.kind}`);
    }
    if (t.tool === 'agent_intel' && d.agent) {
      found.push(`智能体 ${d.agent.name}：${d.messageCount || 0} 条消息`);
      if (d.improvements?.length) calculated.push(`提出 ${d.improvements.length} 项改进`);
    }
    if (t.tool === 'compare_agents' && d.comparison) {
      for (const r of d.reports || []) found.push(r.agent.name+' · 时段内 '+r.messageCount+' 条回复');
    }
    if (t.tool === 'recovery_opportunities') {
      found.push(`${d.count || 0} 个可挽回商机`);
    }
    if (t.tool === 'investigate_operation' && d.diagnosis) {
      found.push('已生成运营调查');
      if (d.diagnosis.conversionRatePct != null) {
        calculated.push(`成交占客户基数 ${d.diagnosis.conversionRatePct}%`);
      }
      for (const h of d.hypotheses || []) hypotheses.push(h);
    }
  }

  if (!found.length && !calculated.length) {
    missing.push('已查询的数据源中证据不足');
  }

  return { found, calculated, inferred, hypotheses, missing };
}

function synthesize(question, traces, context, interp, meta) {
  const okTraces = traces.filter((t) => t.ok);
  const evidenceRows = [];
  let clientBlock = null;
  let matches = [];
  let entities = context?.entities || null;
  let data = {};
  let needsConfirmation = null;
  const evidence = buildEvidence(traces);

  for (const t of okTraces) {
    evidenceRows.push({ tool: t.tool, ms: t.ms, ok: true, category: t.category });
    const d = t.data || {};
    if (t.tool === 'get_client_context' && d.dossierText) {
      clientBlock = d.dossierText;
      data.client = d.client;
      if (d.client?.contact) {
        entities = {
          kind: 'contact',
          name: d.client.contact.name,
          phones: d.client.contact.phone ? [d.client.contact.phone] : [],
          contactId: d.client.contact.id,
        };
        matches = [
          {
            id: d.client.contact.id,
            name: d.client.contact.name,
            phone: d.client.contact.phone,
            stage: d.client.contact.stage,
            reason: 'reasoner',
          },
        ];
      }
    }
    if (t.tool === 'search_contacts' && d.contacts?.length) {
      data.contacts = d.contacts;
      if (!matches.length) {
        matches = d.contacts.map((c) => ({
          id: c.id,
          name: c.name,
          phone: c.phone,
          stage: c.stage,
          reason: '搜索',
        }));
      }
    }
    if (t.tool === 'ops_snapshot') data.snapshot = d;
    if (t.tool === 'stale_leads') data.stale = d;
    if (t.tool === 'campaign_stats') data.campaigns = d.campaigns;
    if (t.tool === 'top_buyers') data.buyers = d.buyers;
    if (t.tool === 'search_messages') data.messages = d.messages;
    if (t.tool === 'list_learnings') data.learnings = d.items;
    if (t.tool === 'conversation_learnings') {
      data.learnings = d.learnings;
      data.objections = d.objections;
    }
    if (t.tool === 'graph_neighbors') data.mindmap = d;
    if (t.tool === 'hybrid_retrieve') data.retrieve = d.hits;
    if (t.tool === 'call_public_api') data.api = d;
    if (t.tool === 'crm_origin_funnel') data.originFunnel = d;
    if (t.tool === 'search_campaigns') data.paidCampaigns = d.campaigns;
    if (t.tool === 'get_campaign_context') data.campaignContext = d;
    if (t.tool === 'revenue_leakage') data.revenueLeakage = d.leakages;
    if (t.tool === 'keyword_to_sale') data.keywordDimensions = d.dimensions;
    if (t.tool === 'attribution_model_compare') data.attributionCompare = d;
    if (t.tool === 'campaign_cohort_analysis') data.cohorts = d.cohorts;
    if (t.tool === 'conversion_discrepancies') data.discrepancies = d.discrepancies;
    if (t.tool === 'imported_report_search') data.importedReports = d.imports;
    if (t.tool === 'tracking_health') data.trackingHealth = d;
    if (t.tool === 'budget_simulation') data.budgetSimulation = d;
    if (t.tool === 'financial_snapshot') data.financialSnapshot = d;
    if (t.tool === 'cashflow_analysis') data.cashflow = d;
    if (t.tool === 'financial_period_compare') data.financialCompare = d;
    if (t.tool === 'accounts_receivable') data.accountsReceivable = d;
    if (t.tool === 'accounts_payable') data.accountsPayable = d;
    if (t.tool === 'expense_breakdown') data.expenseBreakdown = d;
    if (t.tool === 'contract_financial_status') data.contracts = d;
    if (t.tool === 'project_profitability') data.projectProfitability = d;
    if (t.tool === 'campaign_profitability') data.campaignProfitability = d;
    if (t.tool === 'agent_profitability') data.agentProfitability = d;
    if (t.tool === 'ai_usage_summary') data.aiUsage = d;
    if (t.tool === 'ai_cost_by_model') data.aiByModel = d;
    if (t.tool === 'ai_cost_by_provider') data.aiByProvider = d;
    if (t.tool === 'ai_cost_by_agent') data.aiByAgent = d;
    if (t.tool === 'ai_context_breakdown') data.aiContext = d;
    if (t.tool === 'consultation_cost_analysis') data.consultCost = d;
    if (t.tool === 'ai_cost_anomalies') data.aiAnomalies = d;
    if (t.tool === 'budget_status') data.budgetStatus = d;
    if (t.tool === 'cost_optimization') data.costOptimization = d;
    if (t.tool === 'financial_forecast') data.financialForecast = d;
    if (t.tool === 'catalog_search') data.catalogSearch = d;
    if (t.tool === 'catalog_check_availability') data.catalogAvailability = d;
    if (t.tool === 'catalog_top_sellers') data.catalogSales = d;
    if (t.tool === 'catalog_margin_analysis') data.catalogMargins = d;
    if (t.tool === 'catalog_restock_forecast') data.catalogRestock = d;
    if (t.tool === 'catalog_production_capacity') data.catalogCapacity = d;
    if (t.tool === 'catalog_supplier_comparison') data.catalogSuppliers = d;
    if (t.tool === 'proposals_no_reply') data.proposalsNoReply = d;
    if (t.tool === 'objection_stats') data.objections = d;
    if (t.tool === 'response_vs_conversion') data.responseConversion = d;
    if (t.tool === 'open_opportunities') data.opportunities = d;
    if (t.tool === 'operation_diagnosis') data.diagnosis = d;
    if (t.tool === 'list_meetings') data.meetings = d;
    if (t.tool === 'tracking_stats') data.tracking = d;
    if (t.tool === 'resolve_entity') data.entityResolve = d;
    if (t.tool === 'agent_contact_messages') data.agentMessages = d;
    if (t.tool === 'agent_performance') data.agentPerf = d;
    if (t.tool === 'compare_periods') data.periodCompare = d;
    if (t.tool === 'campaign_agent_orders') data.campaignAgentOrders = d;
    if (t.tool === 'purchase_intent_scan') data.purchaseIntent = d;
    if (t.tool === 'contact_journey') data.journey = d;
    if (t.tool === 'agent_intel') data.agentIntel = d;
    if (t.tool === 'compare_agents') data.compareAgents = d;
    if (t.tool === 'recovery_opportunities') data.recovery = d;
    if (t.tool === 'investigate_operation') data.opsInvestigation = d;
    if (t.tool === 'propose_crm_action' && d.needsConfirmation) needsConfirmation = d;
  }

  // Recomendações prescritivas agregadas
  const candidates = [
    ...(data.opsInvestigation?.recommendations || []),
    ...(data.recovery?.recommendations || []),
    ...(data.agentIntel?.improvements || []),
    ...(data.compareAgents?.reports || []).flatMap(r=>r.improvements),
  ];
  const recommendations = [...new Map(candidates.map(r=>[JSON.stringify([r.problem,r.entities]),r])).values()];
  if (recommendations.length) data.recommendations = recommendations.slice(0, 15);
  const firstPending = recommendations.find((r) => r.pendingAction?.needsConfirmation);
  if (firstPending?.pendingAction && !needsConfirmation) {
    needsConfirmation = firstPending.pendingAction;
  }

  const parts = [];
  const reportsForMemory = data.compareAgents?.reports || (data.agentIntel ? [data.agentIntel] : []);
  const refs = [
    ...reportsForMemory.flatMap(r=>[...r.examples.map(e=>({type:'message',id:e.messageId,contactId:e.contactId})),{type:'agent',id:r.agent.id}]),
    ...(data.purchaseIntent?.items || []).flatMap(c=>c.samples.map(m=>({type:'message',id:m.messageId,contactId:c.contactId}))),
    ...(data.journey?.events || []).flatMap(e=>Object.entries(e.ref || {}).filter(([k,id])=>k.endsWith('Id') && typeof id==='string').map(([k,id])=>({type:k.slice(0,-2),id}))),
    ...(data.campaignAgentOrders?.orders || []).map(o=>({type:'order',id:o.id}))
  ];
  data.sourceRefs=[...new Map(refs.map(r=>[r.type+':'+r.id,r])).values()].slice(0,40);
  const ql = fold(question);
  const followMetric = /\b(deal|valor|negocio|negócio|origem|utm|stage|estagio|estágio)\b/.test(ql);

  if (clientBlock && data.client?.contact && /\b(o que (podemos|posso|da pra|da para) fazer|proxim[oa] passo|como avancar|como agir)\b/.test(ql)) {
    const c = data.client.contact;
    const last = data.client.messages?.[0];
    const nextStep = c.stage === 'fechado'
      ? '建议下一步：确认交付和满意度；只有在记录了新需求时才提出新方案。'
      : c.stage === 'proposta'
        ? '建议下一步：确认提案是否已发送并准备跟进；发送前请先确认。'
        : last
          ? '建议下一步：回顾最后一次对话并准备针对性的回复；发送前请先确认。'
          : '建议下一步：先联系并记录需求，再提出方案或预约。';
    parts.push(
      `${c.name} 当前处于 ${c.stage || '未提供阶段'}${c.dealValue ? `，商机金额 ${Number(c.dealValue).toLocaleString('zh-CN', { style: 'currency', currency: 'CNY' })}` : ''}。`,
      last ? `最后一条消息：${String(last.body || '').slice(0, 180)}` : '没有已登记的消息可供评估对话。',
      data.client.proposals?.length ? `已登记 ${data.client.proposals.length} 个提案。` : '没有已登记的提案。',
      data.client.meetings?.length ? `已登记 ${data.client.meetings.length} 个会议。` : '没有已登记的会议。',
      nextStep
    );
  } else if (clientBlock && data.client?.contact && followMetric) {
    const c = data.client.contact;
    const o = c.origin || {};
    if (/\b(deal|valor|negocio|negócio)\b/.test(ql)) {
      parts.push(
        `**${c.name}** · 商机金额：¥ ${Number(c.dealValue || 0).toFixed(2)}`,
        `阶段：${c.stage}`
      );
    } else if (/\b(origem|utm)\b/.test(ql)) {
      parts.push(
        `**${c.name}** · 来源：`,
        o.source || o.campaign || o.medium
          ? `· source=${o.source || '—'} · medium=${o.medium || '—'} · campaign=${o.campaign || '—'} · term=${o.term || '—'} · ref=${o.ref || '—'}`
          : '· 该联系人未归因来源（origin_* 字段为空）。'
      );
    } else if (/\b(stage|estagio|estágio)\b/.test(ql)) {
      parts.push(`**${c.name}** · 阶段：${c.stage}`);
    } else {
      parts.push(clientBlock);
    }
  } else if (clientBlock) {
    parts.push(clientBlock);
  } else if (data.contacts?.length) {
    parts.push(
      '库中联系人:',
      ...data.contacts.map((c) => `· ${c.name} · ${c.stage}${c.campaign ? ` · ${c.campaign}` : ''}`)
    );
  }

  if (data.originFunnel) {
    const f = data.originFunnel;
    const hasFilter = Boolean(f.filters?.source || f.filters?.agent || f.filters?.campaign || f.filters?.withoutPurchase);
    if (!hasFilter) {
      parts.push(
        '',
        '问题中没有来源/智能体筛选——我不会把整个客户库都列为“来源”。',
        '请说明广告系列/来源（例如 Instagram）或联系人。'
      );
    } else {
      parts.push(
        '',
        `来源${f.filters?.source ? ` · ${f.filters.source}` : ''}${f.filters?.agent ? ` · 智能体 ${f.filters.agent}` : ''}${f.filters?.withoutPurchase ? ' · 未购买' : ''}：${f.count} 个线索`,
        ...(f.leads || [])
          .slice(0, 12)
          .map(
            (c) =>
              `· ${c.name} · ${c.stage}${c.origin?.campaign ? ` · ${c.origin.campaign}` : ''}${c.agents?.length ? ` · ${c.agents.join(',')}` : ''}${c.proposals?.length ? ` · ${c.proposals.length} 个提案` : ''}`
          )
      );
      if (!f.count) {
        parts.push('当前数据中没有线索符合该交叉条件（来源/智能体/购买）。');
      }
    }
  }

  if (data.proposalsNoReply) {
    parts.push(
      '',
      `客户未回复的提案：${data.proposalsNoReply.count}`,
      ...(data.proposalsNoReply.items || [])
        .slice(0, 10)
        .map((p) => `· ${p.name} · ${p.title || '提案'} · ${p.daysSince ?? '?'} 天 · ${p.stage}`)
    );
  }

  if (data.snapshot) {
    const s = data.snapshot;
    parts.push(
      '',
      `漏斗：${s.totalContacts} 个联系人 · ${s.msgCount} 条消息 · ${s.orderCount} 个订单 · ¥ ${Number(s.orderSum || 0).toFixed(0)}`,
      ...Object.entries(s.byStage || {}).map(([k, v]) => `· ${k}: ${v}`),
      s.staleCount ? `${s.staleCount} 个停滞线索（7 天+）` : null
    );
  }

  if (data.stale?.leads?.length) {
    parts.push(
      '',
      `需要关注（${data.stale.days} 天）：`,
      ...data.stale.leads.slice(0, 10).map((c) => `· ${c.name} · ${c.stage} · ${c.last_message_at || '无消息'}`)
    );
  } else if (data.stale && Array.isArray(data.stale.leads) && data.stale.leads.length === 0) {
    parts.push('', `没有超过 ${data.stale.days} 天未活动的线索（按 last_message_at）。`);
  }

  if (data.campaigns?.length) {
    parts.push(
      '',
      '广告系列:',
      ...data.campaigns
        .slice(0, 8)
        .map(
          (c) =>
            `· ${c.campaign}：${c.leads} 个线索 · ${c.won} 个成交 · ¥ ${Number(c.orderRevenue || 0).toFixed(0)}`
        )
    );
  }
  if (data.buyers?.length) {
    parts.push(
      '',
      '消费最高:',
      ...data.buyers.slice(0, 8).map((b) => `· ${b.name}: ¥ ${Number(b.revenue || 0).toFixed(0)}`)
    );
  }
  if (data.objections?.ranked?.length) {
    parts.push(
      '',
      '异议（真实消息）:',
      ...data.objections.ranked
        .filter((r) => r.count > 0)
        .slice(0, 6)
        .map((r) => `· ${r.label}: ${r.count}`)
    );
  }
  if (data.responseConversion) {
    const r = data.responseConversion;
    parts.push(
      '',
      `响应时间 × 转化（n=${r.sampleSize}）：`,
      `· 已成交：平均 ${r.avgResponseMinutesWon ?? '—'} 分钟`,
      `· 未成交：平均 ${r.avgResponseMinutesOpen ?? '—'} 分钟`,
      r.note
    );
  }
  if (data.opportunities) {
    const o = data.opportunities;
    parts.push(
      '',
      '商机:',
      ...(o.valuedOpen || []).slice(0, 8).map((c) => `· ${c.name} · ${c.stage} · ¥ ${Number(c.deal_value || 0).toFixed(0)}`),
      (o.stale5d || []).length ? `${o.stale5d.length} 个停滞 5 天+` : null,
      (o.proposalsNoReply || []).length ? `${o.proposalsNoReply.length} 个提案无回复` : null
    );
  }
  if (data.diagnosis) {
    const d = data.diagnosis;
    parts.push(
      '',
      '运营诊断（真实数据）:',
      d.snapshot
        ? `${d.snapshot.totalContacts} 个联系人 · ${d.snapshot.orderCount} 个订单 · ¥ ${Number(d.snapshot.orderSum || 0).toFixed(0)}`
        : null,
      d.conversionRatePct != null ? `成交：占客户基数 ${d.conversionRatePct}%` : null,
      d.campaigns?.[0] ? `主要来源：${d.campaigns[0].campaign}（${d.campaigns[0].leads} 个线索）` : null,
      d.objections?.ranked?.[0]?.count
        ? `主要异议：${d.objections.ranked[0].label}（${d.objections.ranked[0].count}）`
        : null,
      (d.stale || []).length ? `${d.stale.length} 个停滞 5 天+ 的线索` : null,
      d.missing?.length ? `库中缺失：${d.missing.join(', ')}` : null
    );
  }
  if (data.messages?.length) {
    parts.push(
      '',
      '对话片段:',
      ...data.messages.slice(0, 6).map((m) => `· ${m.contactName}: “${m.body}”`)
    );
  }
  if (data.paidCampaigns?.length) {
    parts.push(
      '',
      '付费媒体广告系列（追踪 3.0）:',
      ...data.paidCampaigns.slice(0, 8).map(
        (c) =>
          `· ${c.name} [${c.provider}]：花费 ¥ ${Number(c.financial?.spend || 0).toFixed(2)} · ${c.observedMetrics?.leads || 0} 个线索 · ${c.observedMetrics?.sales || 0} 笔销售 · 净收入 ¥ ${Number(c.observedMetrics?.netRevenue || 0).toFixed(2)}${c.financial?.roas != null ? ` · ROAS ${c.financial.roas}x` : ''}`
      )
    );
  }
  if (data.campaignContext?.campaign) {
    const c = data.campaignContext.campaign;
    parts.push(
      '',
      `广告系列档案“${c.name}”（${c.provider}）：`,
      `· 投入：¥ ${Number(c.financial?.spend || 0).toFixed(2)} · 线索：${c.observedMetrics?.leads || 0} · 销售：${c.observedMetrics?.sales || 0} · 净收入：¥ ${Number(c.observedMetrics?.netRevenue || 0).toFixed(2)}`,
      c.financial?.cpl != null ? `· CPL：¥ ${c.financial.cpl} · CPA：${c.financial.cpa ?? '—'} · ROAS：${c.financial.roas ?? '—'}x` : null
    );
  }
  if (data.revenueLeakage?.length) {
    parts.push(
      '',
      '发现商业流失:',
      ...data.revenueLeakage.slice(0, 6).map((l) => `· [${l.severity}] ${l.title} — ${l.recommendation}`)
    );
  }
  if (data.discrepancies?.length) {
    parts.push(
      '',
      '平台 × CRM 差异:',
      ...data.discrepancies.slice(0, 6).map(
        (d) =>
          `· ${d.campaignName}：平台报告 ${d.platformReportedConversions} 次转化 vs CRM ${d.crmObservedLeads} 个线索 / ${d.crmAttributedSales} 笔销售（Δ 销售：${d.diffPlatformMinusCrmSales}）`
      )
    );
  }
  if (data.importedReports?.length) {
    parts.push(
      '',
      `导入的报告（${data.importedReports.length}）：`,
      ...data.importedReports.slice(0,5).flatMap(r=>[
        `· ${r.filename} · ${r.platform} · ${r.valid_rows} 行 · ${r.status}`,
        ...(r.campaigns || []).slice(0,5).map(c=>`  ${c.name}：CRM 归因 ${c.observedMetrics.sales} 笔销售，累计净收入 ¥ ${c.observedMetrics.netRevenue}。`)
      ])
    );
  }
  if (data.attributionCompare?.first_touch) {
    const ft = data.attributionCompare.first_touch;
    const lp = data.attributionCompare.last_paid;
    parts.push(
      '',
      `归因对比（${data.attributionCompare.windowDays} 天）：`,
      `· 首次来源：${ft.byCampaign?.slice(0, 3).map((x) => `${x.name} (¥ ${x.netRevenue})`).join(', ') || '没有归因销售'}`,
      `· 最后付费：${lp.byCampaign?.slice(0, 3).map((x) => `${x.name} (¥ ${x.netRevenue})`).join(', ') || '没有归因销售'}`
    );
  }
  if (data.budgetSimulation?.allocations?.length) {
    parts.push(
      '',
      `预算模拟（总额 ¥ ${data.budgetSimulation.simulatedBudget}）：`,
      ...data.budgetSimulation.allocations.slice(0, 5).map(
        (a) => `· ${a.campaignName}：当前 ¥ ${a.currentSpend} → 建议 ¥ ${a.suggestedSpend}（${a.delta >= 0 ? '+' : ''}${a.delta}）· ${a.rationale}`
      ),
      `备注：${data.budgetSimulation.disclaimer}`
    );
  }
  if (data.trackingHealth) {
    const h = data.trackingHealth;
    parts.push(
      '',
      `追踪健康状况：来源覆盖率 ${h.originCoveragePct}%（${h.contactsWithoutOrigin} 个无来源），${h.sitesCount} 个网站，${h.totalEvents} 个 SDK 事件。`,
      ...(h.alerts || []).map((a) => `· 警报：${a}`)
    );
  }
  if (data.learnings?.length) {
    parts.push(
      '',
      '记忆:',
      ...data.learnings.slice(0, 5).map((L) => `· ${L.title} (${Math.round((L.confidence || 0) * 100)}%)`)
    );
  }
  if (data.mindmap?.stats) {
    parts.push('', `图谱：${data.mindmap.stats.nodes} 个节点 · ${data.mindmap.stats.edges} 条边`);
  }
  if (data.api?.preview) {
    parts.push('', `API ${data.api.toolName || ''}：${data.api.preview}`);
  }
  if (data.meetings) {
    if (/\b(marcar|agendar|criar)\b/.test(ql)) parts.push('要预约会议，我需要客户、日期、时间和标题。我还没有创建任何预约。');
    parts.push('', `CRM 日程（meetings）：${data.meetings.count}`);
    if (data.meetings.count) {
      parts.push(
        ...data.meetings.meetings
          .slice(0, 10)
          .map((m) => `· ${m.scheduledAt || '—'} · ${m.title} · ${m.contactName || '无联系人'}`)
      );
    } else {
      parts.push(data.meetings.unavailable || '没有已登记的预约。');
    }
  }
  if (data.tracking) {
    parts.push('', `追踪点击：${data.tracking.count}`);
    if (data.tracking.count) {
      parts.push(
        ...Object.entries(data.tracking.bySource || {})
          .slice(0, 8)
          .map(([k, v]) => `· ${k}: ${v}`)
      );
    } else {
      parts.push(data.tracking.unavailable || '库中没有追踪点击。');
    }
  }
  if (data.entityResolve) {
    const e = data.entityResolve;
    parts.push('', `“${e.name}”的解析结果：**${e.kind}**`);
    if (e.agents?.length) {
      parts.push(...e.agents.slice(0, 3).map((a) => `· 智能体：${a.name}${a.role ? `（${a.role}）` : ''}`));
    }
    if (e.contacts?.length) {
      parts.push(...e.contacts.slice(0, 3).map((c) => `· 联系人：${c.name} · ${c.stage}`));
    }
    if (e.note) parts.push(e.note);
  }
  if (data.agentMessages) {
    const a = data.agentMessages;
    parts.push(
      '',
      `消息${a.agent ? ` · 智能体 ${a.agent}` : ''}：${a.count}`,
      ...(a.messages || []).slice(0, 8).map((m) => `· ${m.contactName}: “${m.body}”`),
      a.unavailable || null
    );
  }
  if (data.agentPerf) {
    const a = data.agentPerf;
    parts.push(
      '',
      `表现 · ${a.agent}：${a.contactsTouched} 个联系人 · 订单 ¥ ${Number(a.orderRevenue || 0).toFixed(0)}`,
      ...(a.contacts || []).slice(0, 8).map((c) => `· ${c.name} · ${c.stage} · ${c.msgs} 条消息`)
    );
  }
  if (data.periodCompare) {
    const p = data.periodCompare;
    const fmt = (m) =>
      `${m?.contacts ?? 0} 个联系人 · ${m?.orders ?? 0} 个订单 · ¥ ${Number(m?.orderRevenue || 0).toFixed(0)} · ${m?.messages ?? 0} 条消息`;
    parts.push(
      '',
      `时段对比${p.label ? `（${p.label}）` : ''}：`,
      `· ${p.current?.label || '当前'} [${p.current?.from?.slice(0, 10)} → ${p.current?.to?.slice(0, 10)}]：${fmt(p.current?.metrics)}`,
      `· ${p.previous?.label || '上一个'} [${p.previous?.from?.slice(0, 10)} → ${p.previous?.to?.slice(0, 10)}]：${fmt(p.previous?.metrics)}`,
      p.delta?.contacts?.pct != null ? `· Δ 联系人：${p.delta.contacts.pct}%` : `· Δ 联系人：${p.delta?.contacts?.note || '—'}`,
      p.delta?.orders?.pct != null ? `· Δ 订单：${p.delta.orders.pct}%` : `· Δ 订单：${p.delta?.orders?.note || '—'}`
    );
  }
  if (data.campaignAgentOrders) {
    const x = data.campaignAgentOrders;
    parts.push(
      '',
      '广告系列 × 订单交叉' + (x.agent?.agent ? ` × 智能体 ${x.agent.agent}` : '') + '：',
      ...(x.campaigns || [])
        .slice(0, 6)
        .map(
          (c) =>
            `· ${c.campaign}：${c.leads} 个线索 · ${c.won} 个成交 · 订单 ¥ ${Number(c.orderRevenue || 0).toFixed(0)}`
        ),
      ...(x.orders || [])
        .slice(0, 6)
        .map((o) => `· 订单 ${o.item}：¥ ${Number(o.amount || 0).toFixed(0)} · ${o.contactName} · 广告系列 ${o.campaign || '—'} · 会话 ${o.agents || '无记录'}`),
      x.note || null
    );
  }
  if (data.purchaseIntent) {
    const p = data.purchaseIntent;
    parts.push(
      '',
      (p.mode==='unanswered'?'有明确意向但无回复记录':p.mode==='mismatch'?'新登记或冷线索有明确意向':p.mode==='qualified'?'按明确购买意向筛选':'对话中的商业信号')+' · '+p.count+' 个联系人'+(p.window?' · '+p.window.label:''),
      ...(p.mode==='qualified'?p.campaigns.map(c=>(c.name||'未归因广告系列')+' · '+c.count):[]),
      ...(p.items || [])
        .slice(0, 8)
        .map(
          (c) =>
            `· ${c.name} · ${c.stage} · ${c.intents.map((i) => i.label).join(', ')} · “${c.samples?.[0]?.body}”（消息 ${c.samples?.[0]?.messageId}）`
        ),
      p.contradictions?.length
        ? `阶段×消息矛盾：${p.contradictions.length}`
        : null
    );
  }
  if (data.journey?.ok) {
    const j = data.journey;
    parts.push(
      '',
      `轨迹 · ${j.contact?.name}（${j.contact?.stage}）`,
      j.advanced?.length ? `进展：${j.advanced.join(' · ')}` : null,
      j.stall ? `停滞：${j.stall.kind} — ${j.stall.evidence || ''}` : null,
      ...((j.events || []).slice(-8).map((e) => `· ${String(e.at || '').slice(0, 16)} · ${e.label}`))
    );
  }
  if (data.agentIntel?.ok !== false && data.agentIntel?.agent) {
    const a = data.agentIntel;
    parts.push(
      '',
      `智能体 · ${a.agent.name}${a.agent.role ? `（${a.agent.role}）` : ''}`,
      a.agent.promptPreview ? `提示词：${a.agent.promptPreview}` : null,
      ...(a.findings || []).map((f) => `· ${f.text}`),
      a.note || null
    );
  }
  const reports = data.compareAgents?.reports || [];
  if (reports.length && /mostr|exib|quais conversa/.test(ql) && /conversa|mensage/.test(ql)) {
    const gapsOnly = context?.investigationFocus?.evidenceKind === 'unanswered';
    const examples = reports.flatMap(r=>r.examples.filter(x=>!gapsOnly || x.kind.startsWith('intenção')).map(x=>r.agent.name+' 与 '+x.contact+' · '+x.kind+' · “'+(x.excerpt||x.reply)+'” （消息 '+x.relatedId+' / '+x.messageId+'）'));
    parts.push(examples.length?'支持该结论的对话：':'该时段内没有带此信号的对话。',...examples.slice(0,12));
  } else if (reports.length && /plano|recomen/.test(ql)) {
    parts.push(recommendations.length?'针对所检查会话的计划：':'样本不足以支持具体的会话调整。');
  } else if (data.compareAgents?.reports?.length && /melhor|trat.*objec/.test(fold(question))) {
    parts.push('各智能体会话观察：');
    for (const r of data.compareAgents.reports) {
      const cases=r.examples.filter(x=>x.kind==='resposta após objeção');
      parts.push(r.agent.name+' · 样本中有 '+cases.length+' 条异议回复。',...cases.slice(0,2).map(x=>'“'+x.excerpt+'” → “'+x.reply+'” · '+x.messageId));
    }
    parts.push('记录显示了谁做了回复。要评价质量，需要核实这些对话的结果。');
  } else if (data.compareAgents?.reports?.length && /perd|oportun|sem retorno/.test(fold(question))) {
    parts.push('截至时段结束未获回复的购买信号：');
    for (const report of data.compareAgents.reports) {
      const unanswered = report.examples.filter(x=>x.kind.startsWith('intenção'));
      parts.push(report.agent.name+' · 样本中有 '+unanswered.length+' 条',...unanswered.map(x=>x.contact+' · “'+x.excerpt+'” · 消息 '+x.relatedId));
    }
    parts.push('销售损失及其原因尚未得到证实。');
  } else if (data.compareAgents?.synthesis) {
    parts.push('', '智能体对比:', ...data.compareAgents.synthesis.map((s) => `· ${s}`));
  }
  if (data.opsInvestigation?.temporal) {
    const t=data.opsInvestigation.temporal;
    parts.push(t.current.label+' 对比 '+t.previous.label);
    for (const [key,label] of [['messages','消息'],['orders','新建订单'],['contacts','新联系人']]) parts.push(label+'：'+t.current.metrics[key]+' 对比 '+t.previous.metrics[key]);
    parts.push(data.opsInvestigation.modeNote);
  }
  if (data.opsInvestigation?.diagnosis) {
    const d = data.opsInvestigation.diagnosis;
    parts.push(
      '',
      '运营诊断:',
      d.snapshot
        ? `${d.snapshot.totalContacts} 个联系人 · ${d.snapshot.orderCount} 个订单 · ¥ ${Number(d.snapshot.orderSum || 0).toFixed(0)} · 成交 ${d.conversionRatePct ?? '—'}%`
        : null,
      `已标记意向：${d.purchaseIntentContacts} · 矛盾：${d.contradictions}`,
      ...(d.learnings || []).map(k=>'待复核的历史记忆：'+k.title+'（'+k.id+'）'),
      data.opsInvestigation.modeNote || null
    );
    if (data.opsInvestigation.hypotheses?.length) {
      parts.push('假设（非事实）:', ...data.opsInvestigation.hypotheses.map((h) => `· ${h}`));
    }
  }
  // Síntese Financeiro 3.0 & AI Cost Control
  if (data.catalogSales) {
    const cs = data.catalogSales;
    const label = cs.days === 1 ? '今天' : `最近 ${cs.days} 天`;
    if (!cs.items?.length) {
      parts.push(`商品目录中${label}没有登记订单。`);
    } else {
      parts.push(
        `销售（${label}）：${cs.totalOrders} 个订单（${cs.totalUnitsSold} 件）· 收入 ¥ ${cs.totalRevenueBrl.toFixed(2)} · 订单核算成本 ¥ ${cs.totalCostBrl.toFixed(2)} · 毛利 ¥ ${cs.grossProfitBrl.toFixed(2)}。`
      );
      for (const it of cs.items.slice(0, 6)) {
        parts.push(`· ${it.name}：${it.unitsSold} 件 · 收入 ¥ ${it.revenueBrl.toFixed(2)} · 成本 ¥ ${it.costBrl.toFixed(2)}${it.marginPct != null ? `（毛利率 ${it.marginPct}%）` : ''}`);
      }
    }
  }
  if (data.catalogMargins) {
    const cm = data.catalogMargins;
    if (cm.highestMargin?.length) {
      parts.push('估计毛利率最高的商品：');
      for (const p of cm.highestMargin.slice(0, 5)) {
        parts.push(`· ${p.name}：售价 ¥ ${p.price.toFixed(2)} · 成本 ¥ ${p.cost.toFixed(2)} · 毛利率 ${p.marginPct != null ? `${p.marginPct}%` : '—'}（¥ ${p.marginBrl.toFixed(2)}）`);
      }
    }
    if (cm.highVolumeLowMargin?.length) {
      parts.push('高销量低毛利（<30%）：');
      for (const p of cm.highVolumeLowMargin.slice(0, 5)) {
        parts.push(`· ${p.name}：已售 ${p.unitsSold} 件 · 毛利率 ${p.marginPct}%（成本 ¥ ${p.cost.toFixed(2)} vs 售价 ¥ ${p.price.toFixed(2)}）`);
      }
    }
  }
  if (data.catalogRestock) {
    const cr = data.catalogRestock;
    if (!cr.suggestions?.length) {
      parts.push('目前没有低于补货水平的商品或原料。');
    } else {
      parts.push(
        `建议补货：${cr.totalItemsToRestock} 项 · 预计投入 ¥ ${cr.totalEstimatedBrl.toFixed(2)}：`
      );
      for (const s of cr.suggestions.slice(0, 6)) {
        parts.push(
          `· ${s.productName} [${s.urgency}]：可用 ${s.available} ${s.unit}（最低 ${s.minStock}）· 建议采购 ${s.suggestedQty} ${s.unit}${s.daysOfCover != null ? ` · 可支撑 ${s.daysOfCover} 天` : ' · 无消耗历史'} · 供应商：${s.supplierName}`
        );
      }
    }
  }
  if (data.catalogCapacity) {
    const caps = data.catalogCapacity.capacities || [];
    if (!caps.length) {
      parts.push('没有登记了组成清单的套装或组合商品可用于计算产能。');
    } else {
      parts.push('按当前库存的产能：');
      for (const c of caps.slice(0, 8)) {
        const gargalo = c.bottleneck ? `（瓶颈：${c.bottleneck.name}，可用 ${c.bottleneck.available} ${c.bottleneck.unit}）` : '';
        parts.push(`· ${c.productName}：最多 ${c.unlimited ? '不限' : c.producibleUnits} 件${gargalo}`);
      }
    }
  }
  if (data.catalogSuppliers) {
    const offers = data.catalogSuppliers.offers || [];
    if (!offers.length) {
      parts.push('还没有按商品登记供应商价格/条件表。');
    } else {
      parts.push('已登记的最优供应商条件：');
      for (const o of offers.slice(0, 6)) {
        parts.push(
          `· ${o.product_name} → ${o.supplier_name}：¥ ${Number(o.purchase_price).toFixed(2)}/${o.product_unit} · 交期 ${o.lead_time_days} 天 · 起订 ${o.min_order_qty}${o.commercial_terms ? ` · ${o.commercial_terms}` : ''}`
        );
      }
    }
  }
  if (data.financialSnapshot?.summary) {
    const s = data.financialSnapshot.summary;
    parts.push(
      `财务摘要（${data.financialSnapshot.windowDays} 天）：已收 ¥ ${(s.receivedBrl || 0).toFixed(2)} · 已开票 ¥ ${(s.billedBrl || 0).toFixed(2)} · 支出（权责发生）¥ ${(s.competenceExpensesBrl || 0).toFixed(2)} · 管理结果 ¥ ${(s.operatingResultBrl || 0).toFixed(2)} · 账户余额 ¥ ${(s.accountsBalanceBrl || 0).toFixed(2)}。`,
      `应收：¥ ${(s.arOpenBrl || 0).toFixed(2)}（逾期：¥ ${(s.arOverdueBrl || 0).toFixed(2)}）· 应付：¥ ${(s.apOpenBrl || 0).toFixed(2)}（逾期：¥ ${(s.apOverdueBrl || 0).toFixed(2)}）· AI：${s.aiCostBrl != null ? `¥ ${s.aiCostBrl.toFixed(4)}` : '不可用'}（${s.aiCalls} 次调用）。`
    );
    evidence.calculated.push(`经营利润率：${s.operatingMarginPct != null ? `${s.operatingMarginPct}%` : '不可用（无净收入）'}`);
  }
  if (data.accountsReceivable || data.accountsPayable) {
    parts.push(
      `应收：¥ ${(data.accountsReceivable?.totalOpenBrl || 0).toFixed(2)}（${data.accountsReceivable?.count || 0} 笔，逾期 ¥ ${(data.accountsReceivable?.overdueBrl || 0).toFixed(2)}）。`,
      `应付：¥ ${(data.accountsPayable?.totalOpenBrl || 0).toFixed(2)}（${data.accountsPayable?.count || 0} 笔，逾期 ¥ ${(data.accountsPayable?.overdueBrl || 0).toFixed(2)}）。`
    );
  }
  if (data.contracts) {
    parts.push(
      `合同：${data.contracts.active} 份有效 / 共 ${data.contracts.total} 份 · ${data.contracts.expiringSoon?.length || 0} 份将在未来 30 天内到期 · ${data.contracts.expired?.length || 0} 份已过期。`
    );
    for (const c of (data.contracts.expiringSoon || []).slice(0, 5)) {
      parts.push(`· ${c.title}（${c.counterpartyName}）— 到期于 ${c.end_date} · ¥ ${(c.recurringBrl || c.totalBrl || 0).toFixed(2)}`);
    }
  }
  if (data.aiUsage?.summary) {
    const a = data.aiUsage.summary;
    parts.push(
      `AI 用量：${a.totalCostBrl != null ? `¥ ${a.totalCostBrl.toFixed(4)}` : '成本不可用'} · ${a.totalCalls} 次调用 · ${a.totalTokens.toLocaleString('zh-CN')} tokens（输入 ${a.inputTokens.toLocaleString('zh-CN')} / 输出 ${a.outputTokens.toLocaleString('zh-CN')} / 缓存 ${a.cacheReadTokens.toLocaleString('zh-CN')}）。`
    );
    if (data.aiUsage.byModel?.length) {
      parts.push(`主要模型：${data.aiUsage.byModel.slice(0, 4).map((m) => `${m.label}: ¥ ${m.costBrl.toFixed(4)}（${m.calls}x）`).join(' · ')}。`);
    }
  }
  if (data.agentProfitability?.agents?.length) {
    const topAg = data.agentProfitability.agents.filter((a) => a.calls > 0 || a.attendances > 0).slice(0, 5);
    if (topAg.length) {
      parts.push('各智能体收益（关联收入不重复计算）：');
      for (const a of topAg) {
        parts.push(`· ${a.agentName}：${a.attendances} 次会话 · ${a.calls} 次 AI 调用（${a.tokens.toLocaleString('zh-CN')} tokens，¥ ${a.costBrl.toFixed(4)}）· 关联收入 ¥ ${a.associatedRevenueBrl.toFixed(2)}`);
      }
    }
  }
  if (data.consultCost) {
    parts.push(
      `咨询成本：${data.consultCost.investigationsCount} 次调查 · ${data.consultCost.totalCalls} 次调用 · ${data.consultCost.totalTokens.toLocaleString('zh-CN')} tokens · ¥ ${(data.consultCost.totalCostBrl || 0).toFixed(4)}。`
    );
  }
  if (data.aiContext?.parts?.length) {
    parts.push(
      `上下文估计构成（${data.aiContext.measuredCalls} 次调用）：${data.aiContext.parts.slice(0, 5).map((p) => `${p.part} ${p.sharePct}%（${p.tokens} tok）`).join(' · ')}。`
    );
  }
  if (data.aiAnomalies?.anomalies?.length) {
    parts.push('AI 异常与浪费：');
    for (const w of data.aiAnomalies.anomalies.slice(0, 5)) parts.push(`· ${w.title} — ${w.evidence}`);
  }
  if (data.projectProfitability?.projects?.length) {
    parts.push('各项目收益：');
    for (const p of data.projectProfitability.projects.slice(0, 6)) {
      parts.push(`· ${p.name}：收入 ¥ ${(p.revenueBrl || 0).toFixed(2)} · 总成本（直接+AI+分摊）¥ ${(p.totalCostBrl || 0).toFixed(2)} · 结果 ¥ ${(p.profitBrl || 0).toFixed(2)} · 利润率 ${p.marginPct != null ? `${p.marginPct}%` : '不可用'}`);
    }
  }
  if (data.campaignProfitability?.campaigns?.length) {
    parts.push('各广告系列收益（ROAS × 含 AI 的利润率）：');
    for (const c of data.campaignProfitability.campaigns.slice(0, 6)) {
      parts.push(`· ${c.name}：媒体 ¥ ${c.mediaSpendBrl.toFixed(2)} + AI ¥ ${c.aiCostBrl.toFixed(4)} · 收入 ¥ ${c.attributedRevenueBrl.toFixed(2)} · ROAS ${c.roas != null ? `${c.roas}x` : '—'} · 利润 ¥ ${c.contributionMarginBrl.toFixed(2)}`);
    }
  }
  if (data.costOptimization?.recommendations?.length) {
    parts.push('降本机会：');
    for (const r of data.costOptimization.recommendations.slice(0, 5)) parts.push(`· [${r.area}] ${r.title} — ${r.action}`);
  }
  if (data.financialForecast) {
    const f = data.financialForecast;
    parts.push(
      `保守预测（${f.horizonDays} 天，至 ${f.until}）：当前余额 ¥ ${(f.currentBalanceBrl || 0).toFixed(2)} + 应收 ¥ ${(f.scheduledReceivablesBrl || 0).toFixed(2)} − 应付 ¥ ${(f.scheduledPayablesBrl || 0).toFixed(2)} − 预计 AI 成本 ¥ ${(f.projectedAiCostBrl || 0).toFixed(2)} = 预计余额 ¥ ${(f.projectedEndBalanceBrl || 0).toFixed(2)}。`
    );
  }
  if (data.budgetStatus?.budgets?.length) {
    parts.push(
      `生效中的预算：${data.budgetStatus.budgets.map((b) => `${b.scope_label}: ¥ ${b.spentBrl.toFixed(2)} / ¥ ${b.limitBrl.toFixed(2)}（${b.pct ?? 0}%）`).join(' · ')}。`
    );
  }

  if (recommendations.length) {
    parts.push('', '建议（副驾——敏感操作需要确认）：');
    for (const r of recommendations.slice(0, 8)) {
      parts.push(
        `### ${r.priority?.toUpperCase?.() || 'MEDIA'} · ${r.problem}`,
        `证据：${(r.evidence || []).slice(0, 3).join(' · ')}`,
        `行动：${r.action}`,
        r.limitations
      );
    }
  }

  // Camadas de evidência na resposta
  if (evidence.found.length || evidence.calculated.length || evidence.missing.length) {
    parts.push('', '— 证据 —');
    if (evidence.found.length) parts.push('已发现:', ...evidence.found.slice(0, 8).map((x) => `· ${x}`));
    if (evidence.calculated.length) {
      parts.push('已计算:', ...evidence.calculated.slice(0, 6).map((x) => `· ${x}`));
    }
    if (evidence.inferred.length) {
      parts.push('已推断:', ...evidence.inferred.slice(0, 4).map((x) => `· ${x}`));
    }
    if (evidence.missing.length) {
      parts.push('不可用:', ...evidence.missing.slice(0, 6).map((x) => `· ${x}`));
    }
  }

  const failed = traces.filter((t) => !t.ok);
  const consulted = traces.map((t) => t.tool);

  if (!parts.filter(Boolean).length) {
    return {
      ok: true,
      title: '调查',
      answer: lines(
        isCrmish(question)
          ? '我查了 CRM，但没有足够证据给出结论。'
          : '我查了可用数据源，但没有得出可靠结论。',
        `工具：${consulted.join(', ') || '—'}`,
        failed.length ? `失败：${failed.map((f) => `${f.tool} (${f.error})`).join('; ')}` : null,
        isCrmish(question)
          ? '试试完整姓名、电话，或“没有回复的线索” / “漏斗概览”。'
          : '如果是企业/网站，请发域名或统一社会信用代码。'
      ),
      intent: 'reasoner',
      evidence: evidenceRows,
      evidenceLayers: evidence,
      toolsUsed: consulted,
      sources: [{ name: 'Reasoning Engine', note: '无结果' }],
      confidence: 0.35,
      investigation: meta.investigation,
      data: { traces: consulted, needsConfirmation },
    };
  }

  return {
    ok: true,
    title: data.opsInvestigation
      ? '运营 · 诊断'
      : data.journey?.ok
        ? `轨迹 · ${data.journey.contact?.name || '联系人'}`
        : clientBlock
          ? `档案 · ${entities?.name || '联系人'}`
          : '调查',
    answer: lines(...parts),
    intent: 'reasoner',
    entities,
    matches,
    data: {
      ...data,
      toolsUsed: consulted,
      needsConfirmation,
      plannedVia: meta.plannedVia,
      plan: meta.plan,
      recommendations: recommendations.slice(0, 15),
    },
    recommendations: recommendations.slice(0, 15),
    evidence: evidenceRows,
    evidenceLayers: evidence,
    toolsUsed: consulted,

    investigation: meta.investigation,
    sources: [
      { name: 'Reasoning Engine', note: `${okTraces.length} tools · ${meta.rounds} round(s)` },
      ...okTraces.slice(0, 8).map((t) => ({ name: t.tool, ms: t.ms, note: 'ok' })),
    ],
    followUps: interp.agentIds ? ['展示这些对话','制定改进计划'] : recommendations.length
      ? ['今天可以挽回哪些商机？', '分析我的智能体', '调查我的商业运营']
      : ['谁需要关注？', '漏斗概览', '完整运营分析'],
    suggestions: ['挽回线索', '购买意向', '联系人轨迹'],
    pendingAction: needsConfirmation || undefined,
  };
}

async function executeSteps(steps, traces, timeline, budget) {
  for (const step of steps) {
    if (budget.calls >= BUDGET.maxToolCalls) {
      timeline.push({ phase: 'limit', label: '工具预算已用尽', ok: false });
      break;
    }
    if (Date.now() - budget.started > BUDGET.timeoutMs) {
      timeline.push({ phase: 'limit', label: '调查超时', ok: false });
      break;
    }
    // loop prevention: same tool+args already ok
    const sig = `${step.tool}:${JSON.stringify(step.args || {})}`;
    if (budget.seen.has(sig)) continue;
    budget.seen.add(sig);

    const def = getToolDef(step.tool);
    timeline.push({
      phase: 'execute',
      label: `执行 ${step.tool}`,
      tool: step.tool,
      risk: def?.risk,
    });
    budget.calls += 1;
    const tr = await runTool(step.tool, step.args || {}, { allowSensitive: false });
    traces.push(tr);
    timeline.push({
      phase: 'result',
      label: tr.ok ? `${step.tool} ok` : `${step.tool} 失败`,
      tool: step.tool,
      ok: tr.ok,
      ms: tr.ms,
      error: tr.error,
    });

    if (step.tool === 'list_public_apis' && tr.ok && tr.data?.tools?.[0]) {
      /* caller may chain */
    }
    if (step.tool === 'search_contacts' && tr.ok && tr.data?.contacts?.[0]) {
      const cid = tr.data.contacts[0].id;
      const ctxSig = `get_client_context:{"contactId":"${cid}"}`;
      if (!budget.seen.has(ctxSig) && !steps.some((s) => s.tool === 'get_client_context')) {
        budget.seen.add(ctxSig);
        budget.calls += 1;
        const ctxTr = await runTool('get_client_context', { contactId: cid });
        traces.push(ctxTr);
        timeline.push({
          phase: 'result',
          label: ctxTr.ok ? 'get_client_context ok' : 'get_client_context 失败',
          tool: 'get_client_context',
          ok: ctxTr.ok,
          ms: ctxTr.ms,
        });
      }
    }
  }
}

/**
 * @returns {Promise<object|null>} payload consultQuery ou null se deve cair no pipeline antigo
 */
export async function reason(question, { context = null, aiOverride = null, fetchImpl = fetch } = {}) {
  const q = String(question || '').trim();
  if (!q) return null;
  const aiConfig = resolveConsultAiConfig(aiOverride);

  const l = fold(q);
  if (/^(salvar|salva)\s+(conhecimento|aprendizado)/.test(l)) return null;

  const grounded = groundContext(q, context);
  const ctx = grounded.context;

  const timeline = [];
  const started = Date.now();
  timeline.push({
    phase: 'interpret',
    label: grounded.followUp
      ? '解析跟进（继承上下文）'
      : grounded.topicChange
        ? '解析（话题切换）'
        : '解析请求',
  });
  const interp = interpret(q, ctx);

  if (/antes.+depois/.test(l) && /instru|prompt|campanh/.test(l) && !resolveComparePeriods(l)) {
    return {ok:true,intent:'reasoner',title:'时段对比',answer:'我需要一个基准日期。CRM 不记录广告系列的发布时间，也不记录智能体指令的带日期版本。',sources:[{name:'CRM',note:'事件日期不可用'}]};
  }
  if (interp.unresolved) return {ok:true,intent:'reasoner',answer:'在登记信息中未能将 '+interp.unresolved+' 识别为智能体。“智能体”中使用的名称是什么？',sources:[{name:'Agentes do CRM'}]};
  if (interp.needsClarification) {
    return {
      ok: true,
      title: '澄清',
      answer:
        '要继续跟进，我需要当前焦点的联系人（姓名或电话）。之前的上下文没有提供锚定线索。',
      intent: 'reasoner',
      confidence: 0.3,
      investigation: { steps: timeline, toolsUsed: [], rounds: 0 },
      sources: [{ name: 'Reasoning Engine', note: '需要澄清' }],
    };
  }

  timeline.push({
    phase: 'plan',
    label: `目标：${(interp.goals || []).join(', ') || '探索'} · 槽位：${(interp.requiredSlots || []).join(', ') || '—'}`,
  });

  // Plano magro local primeiro (slots). LLM só se modo LLM ativo e não for específico / follow-up.
  let steps = planLocal(q, ctx, interp, { round: 1 });
  let plannedVia = 'local';
  if (aiConfig.effectiveMode === 'llm' && aiConfig.configured && !grounded.followUp && ((!interp.specific && !interp.requiredSlots?.length) || interp.goals.includes('crm_explore') || (interp.goals.includes('ops_autonomous') && !interp.periods))) {
    const llmSteps = await planWithLlm(q, ctx, interp, aiConfig, fetchImpl);
    if (llmSteps?.length) {
      steps = interp.goals.includes('ops_autonomous') ? [...steps,...llmSteps].slice(0,8) : llmSteps;
      if(interp.goals.includes('crm_explore')) interp.requiredSlots=[];
      plannedVia = 'llm';
    }
  }
  if (!steps.length) steps = planLocal(q, ctx, interp, { round: 1 });
  if (!steps.length) return null;

  timeline.push({
    phase: 'plan',
    label: `计划（${plannedVia}）：${steps.map((s) => s.tool).join(' → ')}`,
  });

  const traces = [];
  const budget = { calls: 0, started, seen: new Set() };
  let rounds = 0;
  let current = steps;

  while (rounds < BUDGET.maxRounds) {
    rounds += 1;
    timeline.push({ phase: 'round', label: `第 ${rounds} 轮` });
    await executeSteps(current, traces, timeline, budget);

    const listApi = traces.filter((t) => t.tool === 'list_public_apis').at(-1);
    if (isExternalLookup(q) && listApi?.ok && listApi.data?.tools?.[0]) {
      const first = listApi.data.tools[0];
      const digits = q.replace(/\D/g, '');
      const input =
        digits.length >= 8
          ? digits
          : (q.match(/\b[a-z0-9.-]+\.[a-z.]{2,}\b/i) || [])[0] || '';
      const sig = `call_public_api:${first.id}`;
      if (!budget.seen.has(sig) && budget.calls < BUDGET.maxToolCalls) {
        budget.seen.add(sig);
        budget.calls += 1;
        const tr = await runTool('call_public_api', { id: first.id, input });
        traces.push(tr);
        timeline.push({
          phase: 'result',
          label: tr.ok ? 'call_public_api ok' : 'call_public_api 失败',
          tool: 'call_public_api',
          ok: tr.ok,
          ms: tr.ms,
        });
      }
    }

    timeline.push({ phase: 'analyze', label: '分析结果与缺口' });
    const gaps = analyzeGaps(interp, traces, q, ctx);
    if (!gaps.length) break;
    if (budget.calls >= BUDGET.maxToolCalls || Date.now() - started > BUDGET.timeoutMs) break;

    timeline.push({
      phase: 'replan',
      label: `缺口：${gaps.map((g) => g.reason).join('; ')}`,
    });
    current = gaps.map((g) => ({ tool: g.tool, args: g.args || {} }));
  }

  timeline.push({ phase: 'synthesize', label: '交叉核对证据并回答' });

  const meta = {
    plannedVia,
    plan: steps.map((s) => s.tool),
    rounds,
    investigation: {
      steps: timeline,
      toolsUsed: traces.map((t) => t.tool),
      rounds,
      ms: Date.now() - started,
      goals: interp.goals,
      budget: { calls: budget.calls, max: BUDGET.maxToolCalls },
      followUp: Boolean(grounded.followUp),
    },
  };

  const baseOut = synthesize(q, traces, ctx, interp, meta);
  const { out, aiEngine } = await synthesizeWithLlm(q, baseOut, traces, ctx, aiConfig, meta, fetchImpl);
  if (aiEngine.usedLlm) {
    timeline.push({ phase: 'llm', label: `基于证据，使用 ${aiEngine.providerName}（${aiEngine.model}）综合` });
  } else if (aiEngine.fallbackReason) {
    timeline.push({ phase: 'llm', label: `降级到本地：${aiEngine.fallbackReason}` });
  }
  const focus = buildInvestigationFocus(out, q, grounded.followUp ? ctx : null);
  if (interp.agentIds) Object.assign(focus,{evidenceKind:/oportun|sem retorno|perd/.test(l)?'unanswered':grounded.followUp?ctx?.investigationFocus?.evidenceKind:null,agentIds:interp.agentIds,window:interp.window || null,contactIds:[],contactId:null,focusName:null,filters:{}});
  out.data = { ...(out.data || {}), investigationFocus: focus, agentHint: interp.agent || null };
  out.investigationFocus = focus;
  out.aiEngine = aiEngine;

  return out;
}
