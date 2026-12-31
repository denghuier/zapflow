/**
 * Cérebro da Consulta: leitura operacional, follow-ups, comandos em PT
 * e continuidade de assunto — sem despejar catálogo.
 */


function fold(s) {
  return String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '');
}

function lines(...parts) {
  return parts.filter((p) => p != null && String(p).trim() !== '').join('\n');
}

function pickAction(actions, id) {
  return (actions || []).find((a) => a.id === id) || null;
}

/** Uma linha de leitura pro operador — só com o que veio das fontes. */
export function buildInsight(out = {}) {
  const e = out.entities || {};
  const c = out.data?.company || {};
  const matches = out.matches || [];
  const bits = [];

  if (e.kind === 'company') {
    if (e.situation) bits.push(e.situation);
    if (e.city || e.uf) bits.push([e.city, e.uf].filter(Boolean).join('/'));
    if (c.porte) bits.push(c.porte);
    if (!(e.phones || []).length) bits.push('无公开电话');
    else bits.push('有电话');
    if ((e.sites || []).length) bits.push(`网站 ${e.sites[0]}`);
    if (matches.length) bits.push(`已在库中（${matches[0].name}）`);
    else bits.push('不在库中');
  } else if (e.kind === 'domain') {
    bits.push(e.name || '域名');
    if ((e.emails || []).length) bits.push('注册信息中有邮箱');
    if (matches.length) bits.push('已在库中');
    else bits.push('不在库中');
  } else if (e.kind === 'process') {
    if (e.tribunal) bits.push(e.tribunal);
    if (e.classe) bits.push(e.classe);
    if (matches.length) bits.push(`关联到 ${matches[0].name}`);
    else bits.push('库中无关联');
  }

  return bits.filter(Boolean).slice(0, 5).join(' · ');
}

/** Próximas perguntas naturais — nunca chips de API. */
export function buildFollowUps(out = {}) {
  const e = out.entities || {};
  const c = out.data?.company || {};
  const matches = out.matches || [];
  const asks = [];

  if (e.kind === 'company') {
    if ((c.socios || []).length) asks.push('股东有哪些？');
    if ((e.phones || []).length || (e.emails || []).length) asks.push('给我联系方式');
    else if ((e.sites || []).length) asks.push(`查询域名 ${e.sites[0]}`);
    if (e.address || e.cep) asks.push('在哪里？');
    if (matches.length) asks.push('已在库中吗？');
    else asks.push('转为线索');
    if ((e.sites || []).length && !asks.some((a) => /domínio/i.test(a))) {
      asks.push(`看看网站 ${e.sites[0]}`);
    }
    if (c.capital) asks.push('注册资本是多少？');
  } else if (e.kind === 'domain') {
    asks.push('注册信息里有邮箱吗？');
    asks.push(matches.length ? '已在库中吗？' : '转为线索');
    if (e.name) asks.push(`${e.name} 的 DNS`);
  } else if (e.kind === 'process') {
    asks.push(matches.length ? '关联的客户是谁？' : '已在库中吗？');
    asks.push('哪个法院？');
  }

  // unique, max 3
  const seen = new Set();
  return asks.filter((a) => {
    const k = fold(a);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  }).slice(0, 3);
}

export function decorateOpsResult(out) {
  if (!out || !out.entities) return out;
  const insight = buildInsight(out);
  const followUps = buildFollowUps(out);
  return {
    ...out,
    insight,
    followUps,
    suggestions: followUps,
  };
}

/**
 * Comandos em linguagem natural com foco aberto.
 * Retorna null se não for comando.
 */
export function parseOpsCommand(question, context = {}) {
  const l = fold(question).trim();
  if (!l || !context?.entities) return null;
  const entities = context.entities;
  const actions = context.actions || [];
  const name = entities.fantasy || entities.name || '这个';

  // salvar conhecimento aprendido na Consulta
  if (
    /\b(salva(r)?\s+(o\s+)?conhecimento|salva(r)?\s+(isso|essa\s+ficha|esse\s+dado)|aprende(r)?\s+(isso|essa)|guarda(r)?\s+(no\s+)?conhecimento|memoriza(r)?)\b/.test(
      l
    )
  ) {
    return { type: 'save_knowledge' };
  }

  // criar lead
  if (
    /\b(cria(r)?(\s+um)?\s+lead|vira\s+lead|transforma(r)?\s+em\s+lead|gera\s+lead|salva\s+(como\s+)?lead|quero\s+(um\s+)?lead)\b/.test(
      l
    )
  ) {
    const action = pickAction(actions, 'create_lead');
    if (action) return { type: 'crm', action, confirm: `已创建 ${name} 的线索。` };
  }

  // esteira / pipeline
  if (
    /\b(esteira|pipeline|qualifica(r|do)?|coloca(r)?\s+na\s+esteira|manda\s+pro\s+funil|pro\s+funil)\b/.test(l)
  ) {
    const action = pickAction(actions, 'pipeline');
    if (action) return { type: 'crm', action, confirm: `${name} 已推进漏斗。` };
  }

  // vincular
  if (/\b(vincula(r)?|liga(r)?\s+(ao|no|na)\s+cliente|amarra(r)?)\b/.test(l)) {
    const action = pickAction(actions, 'link_customer');
    const matches = context.matches || [];
    if (action && matches.length) {
      return {
        type: 'crm',
        action: {
          ...action,
          payload: { ...action.payload, contactId: matches[0].id },
        },
        confirm: `已关联 ${matches[0].name}。`,
      };
    }
    if (!matches.length) {
      return {
        type: 'say',
        title: '关联',
        answer: lines(
          `${name} 与库中任何记录都不匹配。`,
          '创建线索，或在“客户”中搜索该客户。'
        ),
      };
    }
  }

  // copiar
  if (/\b(copia(r)?|me\s+passa|passa\s+o|manda\s+o)\b/.test(l)) {
    if (/\b(email|e-mail)\b/.test(l) && entities.emails?.[0]) {
      return {
        type: 'copy',
        value: entities.emails[0],
        title: '邮箱',
        answer: entities.emails[0],
      };
    }
    if (/\b(telefone|fone|whatsapp|wpp|celular)\b/.test(l) && entities.phones?.[0]) {
      return {
        type: 'copy',
        value: entities.phones[0],
        wa: `https://wa.me/55${String(entities.phones[0]).replace(/^55/, '')}`,
        title: '电话',
        answer: entities.phones[0],
      };
    }
    if (/\b(site|dominio|domínio|url)\b/.test(l) && entities.sites?.[0]) {
      const site = entities.sites[0].startsWith('http')
        ? entities.sites[0]
        : `https://${entities.sites[0]}`;
      return { type: 'copy', value: site, title: '网站', answer: site };
    }
    if (/\b(cnpj|documento)\b/.test(l) && entities.cnpj) {
      return { type: 'copy', value: entities.cnpj, title: '统一社会信用代码', answer: entities.cnpj };
    }
    if (/\b(endereco|endereço)\b/.test(l) && entities.address) {
      return { type: 'copy', value: entities.address, title: '地址', answer: entities.address };
    }
    if (/\b(processo)\b/.test(l) && entities.processNumber) {
      return {
        type: 'copy',
        value: entities.processDisplay || entities.processNumber,
        title: '案件',
        answer: entities.processDisplay || entities.processNumber,
      };
    }
  }

  // abrir ficha / dossiê do foco (dela/dele/dessa/deste ou sem complemento)
  if (
    /\b(abre|abrir|mostra|mostrar|exibe|exibir|traz|puxa)\b/.test(l) &&
    /\b(ficha|dossi[eê]|board|painel|prontuario|prontuário)\b/.test(l) &&
    !/\b(cnpj|cep|processo|dominio|domínio)\b/.test(l)
  ) {
    return {
      type: 'open_ficha',
      title: `档案 · ${name}`,
      answer: lines(
        `已在看板中打开 **${name}** 的档案。`,
        '线索、推进漏斗、复制网站——或者问我缺少什么。'
      ),
    };
  }

  // abrir whatsapp
  if (/\b(abre|abrir|chama|chamar|manda zap|whatsapp)\b/.test(l) && entities.phones?.[0]) {
    const phone = entities.phones[0];
    return {
      type: 'copy',
      value: phone,
      wa: `https://wa.me/55${String(phone).replace(/^55/, '')}`,
      title: 'WhatsApp',
      answer: lines(`WhatsApp：${phone}`, '通过看板按钮打开，或粘贴到应用中。'),
    };
  }

  // aprofundar domínio a partir do foco empresa
  if (
    /\b(consulta(r)?\s+(o\s+)?(site|dominio|domínio)|olha(r)?\s+(o\s+)?(site|dominio|domínio)|whois|dns|ssl)\b/.test(
      l
    ) &&
    entities.sites?.[0]
  ) {
    const host = fold(l).match(/([a-z0-9-]+\.(?:com\.)?br|[a-z0-9-]+\.[a-z]{2,})/);
    return {
      type: 'lookup_domain',
      domain: host?.[1] || entities.sites[0],
    };
  }

  // CEP do foco
  if (/\b(consulta(r)?\s+(o\s+)?cep|geo|coordenadas)\b/.test(l) && entities.cep) {
    return { type: 'lookup_cep', cep: entities.cep };
  }

  return null;
}

export function runOpsCommand(cmd) {
  if (!cmd) return null;
  if (cmd.type === 'say') {
    return {
      ok: true,
      title: cmd.title || '咨询',
      answer: cmd.answer,
      intent: 'ops_command',
      suggestions: [],
    };
  }
  if (cmd.type === 'copy') {
    return {
      ok: true,
      title: cmd.title || '已复制',
      answer: cmd.answer,
      intent: 'ops_command',
      copyValue: cmd.value,
      wa: cmd.wa || undefined,
      suggestions: [],
    };
  }
  if (cmd.type === 'crm' && cmd.action) {
    return {
      ok:true,title:'确认操作',answer:'应用改动到 CRM 前请先确认。',
      intent:'ops_command',pendingAction:{needsConfirmation:true,action:cmd.action.id,payload:cmd.action.payload || {},message:cmd.action.label},suggestions:[]
    };
  }
  return null;
}

/** Continuação conversacional com foco aberto — além do answerFromOpsContext básico. */
export function answerBrainFollowup(question, context = {}) {
  const entities = context.entities || {};
  const company = context.data?.company || {};
  const matches = Array.isArray(context.matches) ? context.matches : [];
  if (!entities || (!entities.cnpj && !entities.sites?.length && !entities.processNumber && !entities.name)) {
    return null;
  }

  const l = fold(question);
  const name = entities.fantasy || entities.name || '本次操作';

  const pack = (title, answer, extra = {}) => ({
    ok: true,
    title,
    answer,
    intent: 'ops_context',
    entities,
    data: context.data,
    matches,
    actions: context.actions || [],
    followUps: buildFollowUps({ entities, data: context.data, matches }),
    sources: [{ name: '当前打开的操作上下文', note: 'ok' }],
    ...extra,
  });

  // “me dá tudo / completo / de novo”
  if (/\b(tudo|completo|de novo|repete|resumo|me fala|conta\s+(mais|td|tudo)|o que (e|é)|status)\b/.test(l)) {
    return pack(
      `摘要 · ${name}`,
      lines(
        name,
        entities.cnpj ? `统一社会信用代码 ${entities.cnpj}` : null,
        entities.situation ? `状态：${entities.situation}` : null,
        company.porte ? `规模：${company.porte}` : null,
        company.abertura ? `成立日期：${company.abertura}` : null,
        company.capital ? `注册资本：${company.capital}` : null,
        entities.cnae ? `CNAE：${entities.cnae}` : null,
        entities.address || [entities.city, entities.uf].filter(Boolean).join(' / ') || null,
        (entities.phones || [])[0] ? `电话：${entities.phones[0]}` : null,
        (entities.emails || [])[0] ? `邮箱：${entities.emails[0]}` : null,
        (entities.sites || [])[0] ? `网站：${entities.sites[0]}` : null,
        matches.length ? `在库中：${matches.map((m) => m.name).join(', ')}` : '不在库中',
        buildInsight({ entities, data: context.data, matches })
      )
    );
  }

  if (/\b(capital|patrimonio|patrimônio)\b/.test(l)) {
    return pack(
      `注册资本 · ${name}`,
      company.capital ? `注册资本：${company.capital}` : '数据源中没有注册资本。'
    );
  }

  if (/\b(situacao|situação|ativa|baixada|inapta|suspensa)\b/.test(l)) {
    return pack(
      `状态 · ${name}`,
      entities.situation
        ? `${name} 的状态为 ${entities.situation}。`
        : '数据源中没有登记状态。'
    );
  }

  if (/\b(idade|quando abriu|abertura|fundada|fundacao|fundação)\b/.test(l)) {
    return pack(
      `成立日期 · ${name}`,
      company.abertura ? `成立日期：${company.abertura}` : '没有成立日期数据。'
    );
  }

  if (/\b(risco|vale a pena|confiavel|confiável|seria(a)?)\b/.test(l)) {
    const notes = [];
    if (entities.situation) {
      const sit = fold(entities.situation);
      if (/ativa|ativa regular|isenta/.test(sit)) notes.push(`公开状态：${entities.situation}。`);
      else notes.push(`注意：状态为 ${entities.situation}。`);
    }
    if (company.porte) notes.push(`规模：${company.porte}。`);
    if (company.abertura) notes.push(`成立于 ${company.abertura}。`);
    if (!(ePhones(entities).length)) notes.push('数据源中没有公开电话。');
    notes.push('这只是对公开数据的解读，并非尽职调查。');
    return pack(`解读 · ${name}`, lines(...notes));
  }

  if (/\b(secundari|outras atividades|cnaes?\s+secund)\b/.test(l)) {
    const list = company.secundarias || [];
    if (!list.length) return pack(`CNAE · ${name}`, '数据源中没有次要 CNAE。');
    return pack(
      `CNAE · ${name}`,
      lines(...list.slice(0, 8).map((s) => `· ${s}`))
    );
  }

  if (/\b(natureza|juridica|jurídica)\b/.test(l)) {
    return pack(
      `性质 · ${name}`,
      company.natureza || '没有法律性质数据。'
    );
  }

  if (/\b(tribunal|classe|orgao|órgão)\b/.test(l) && entities.kind === 'process') {
    return pack(
      `案件 · ${name}`,
      lines(
        entities.processDisplay || entities.processNumber,
        entities.tribunal ? `法院：${entities.tribunal}` : null,
        entities.classe ? `类别：${entities.classe}` : null
      )
    );
  }

  if (/\b(proximo|próximo|e agora|o que (eu )?fa[cç]o|sugere|sugest)\b/.test(l)) {
    const insight = buildInsight({ entities, data: context.data, matches });
    const moves = [];
    if (!matches.length) moves.push('创建线索或推进漏斗');
    else moves.push(`关联到 ${matches[0].name}`);
    if ((entities.phones || [])[0]) moves.push('打开公开联系人的 WhatsApp');
    if ((entities.sites || [])[0]) moves.push(`查询域名 ${entities.sites[0]}`);
    if (!(entities.phones || []).length && (entities.sites || []).length) {
      moves.push('在网站上查找联系方式');
    }
    return pack(
      `下一步 · ${name}`,
      lines(insight, '', ...moves.map((m, i) => `${i + 1}. ${m}`))
    );
  }

  // site / domínio do foco — resposta direta, sem reabrir board
  if (/\b(site|dominio|domínio|url|link|www)\b/.test(l) && (entities.sites || [])[0]) {
    const site = entities.sites[0];
    const url = site.startsWith('http') ? site : `https://${site}`;
    return {
      ok: true,
      title: `网站 · ${name}`,
      answer: lines(`**${name}** 的网站：\`${site}\``, url),
      intent: 'site_answer',
      entities,
      data: context.data,
      matches,
      actions: context.actions || [],
      copyValue: url,
      followUps: ['复制网站', '查询网站', '转为线索'],
      sources: [{ name: '当前焦点', note: 'site' }],
    };
  }

  // lero / confusão / interjeição — NÃO recicla a ficha
  if (
    /^(osh|oxe|oxi|uei|ue|ué|ha+|hã+|hum+|hmm+|aff+|mds|nossa|serio|sério|kk+|haha+|rsrs+|wtf|what|hein|oi|eai|e aí|e ai|ok|certo|blz|beleza|ta|tá|uhum+|ahn+|aham+)\??!?\.?$/.test(
      l
    )
  ) {
    return {
      ok: true,
      title: name,
      answer: lines(
        `仍在 **${name}**。`,
        '提个正经问题吧：网站、股东、线索、漏斗……'
      ),
      intent: 'chat_react',
      entities,
      data: context.data,
      matches,
      actions: context.actions || [],
      followUps: buildFollowUps({ entities, data: context.data, matches }),
      sources: [],
    };
  }

  // pronomes / deixis curta
  if (/^(ela|ele|dessa|desse|da empresa|do site|disso)\??$/.test(l)) {
    return {
      ok: true,
      title: `关于 · ${name}`,
      answer: lines(
        `仍在 **${name}**。`,
        buildInsight({ entities, data: context.data, matches }),
        '可以问网站、股东、联系方式、线索或漏斗。'
      ),
      intent: 'chat_react',
      entities,
      data: context.data,
      matches,
      actions: context.actions || [],
      followUps: buildFollowUps({ entities, data: context.data, matches }),
      sources: [],
    };
  }

  return null;
}

function ePhones(entities) {
  return entities.phones || [];
}
