// Ferramentas da V2 para qualquer IA ou script (MCP com token), Fase 6.
//
// Consultar: a Central, atrasados, o que vence na semana, o que espera o cliente, o dinheiro do processo.
// Operar: abrir processo, concluir etapa, mudar a data prevista (com motivo), criar a compra do processo.
// Montar: criar modelo de processo (com o pós-venda), campos próprios e regras "quando → então".
// As regras são as mesmas da tela: a data prometida ao cliente não muda por aqui (só por negociação
// aceita ou por quem tem a permissão), mudar prazo exige motivo e tudo fica no rastro como "MCP".
import { unidadeAtualId } from './db.mjs';
import { acaoNaEtapa, criarProcesso, emTransacao, lerProcesso, mudarPrazo, salvarModelo } from './processos.mjs';
import { criarCompraDoProcesso, dinheiroDoProcesso, sugestaoDeCompra } from './recursos.mjs';
import { salvarPosVendaDoModelo } from './carteira.mjs';
import { centralPara } from './central-gestao.mjs';
import { listarCampos, criarCampo, salvarValores, ENTIDADES as ENTIDADES_DE_CAMPO, TIPOS as TIPOS_DE_CAMPO } from './campos.mjs';
import { listarRegras, salvarRegra, GATILHOS, ACOES } from './regras.mjs';
import { criarDependencia } from './dependencias.mjs';
import { lancarHoras } from './horas.mjs';

const AUTOR = { autorNome: 'MCP', origem: 'api' };
const obj = (props, required = []) => ({ type: 'object', properties: props, required });
const S = { type: 'string' };

export const FERRAMENTAS_V2 = [
  { name: 'zapflow_central', description: '门店管理中心概览：流程、合同、资金、质量与客户池，附来源清单（流程和客户 id）。', inputSchema: obj({ visao: { type: 'string', enum: ['executiva', 'operacional', 'contratual', 'financeira', 'qualidade', 'carteira', 'equipes'] } }) },
  { name: 'listar_atrasados', description: '已逾期和有风险的流程，包含阶段与逾期天数。', inputSchema: obj({}) },
  { name: 'vence_esta_semana', description: '未来 7 天内到期或计划交付的阶段与事项。', inputSchema: obj({}) },
  { name: 'esperando_cliente', description: '因等待客户（审批、材料、付款）而停滞的事项，以及被供应商或团队卡住的事项。', inputSchema: obj({}) },
  { name: 'ver_processo', description: '查看流程的阶段、期限、阻塞、交付物及历史记录。', inputSchema: obj({ processo_id: S }, ['processo_id']) },
  { name: 'dinheiro_do_processo', description: '流程的已售、已收、待收款、实际成本与毛利。', inputSchema: obj({ processo_id: S }, ['processo_id']) },
  { name: 'abrir_processo', description: '基于模板为客户创建流程（日期取自模板）。', inputSchema: obj({ cliente_id: S, modelo_id: S, titulo: S, inicio: { type: 'string', description: 'YYYY-MM-DD；留空 = 今天' } }, ['cliente_id']) },
  { name: 'concluir_etapa', description: '完成一个阶段（规则仍然生效：必填交付物、客户审批、待处理采购）。', inputSchema: obj({ processo_id: S, etapa_id: S }, ['processo_id', 'etapa_id']) },
  { name: 'mudar_prazo', description: '修改阶段的预计日期，必须填写原因。向客户承诺的日期不能通过此处修改。', inputSchema: obj({ processo_id: S, etapa_id: S, data: { type: 'string', description: 'YYYY-MM-DD' }, motivo: S }, ['processo_id', 'etapa_id', 'data', 'motivo']) },
  { name: 'criar_compra_do_processo', description: '创建关联到流程（及阶段）的采购。不提供明细时，使用指定供应商缺货商品的建议明细。', inputSchema: obj({ processo_id: S, supplier_id: S, etapa_id: S, previsto_em: S, itens: { type: 'array', items: obj({ product_id: S, quantidade: { type: 'number' }, custo_unit_cents: { type: 'number' } }, ['product_id', 'quantidade']) } }, ['processo_id', 'supplier_id']) },
  { name: 'listar_campos', description: '列出企业的自定义字段（客户、流程、合同）及其类型和选项。', inputSchema: obj({ entidade: { type: 'string', enum: ['cliente', 'processo', 'contrato'] } }) },
  { name: 'criar_campo', description: '创建自定义字段（例如：流程中的“房屋面积”）。类型：texto、numero、data、lista（带 opcoes）、sim_nao。', inputSchema: obj({ entidade: { type: 'string', enum: ['cliente', 'processo', 'contrato'] }, nome: S, tipo: { type: 'string', enum: ['texto', 'numero', 'data', 'lista', 'sim_nao'] }, opcoes: { type: 'array', items: S }, obrigatorio: { type: 'boolean' } }, ['entidade', 'nome', 'tipo']) },
  { name: 'preencher_campos', description: '填写客户、流程或合同的自定义字段。valores: { campo_id: valor }。', inputSchema: obj({ entidade: { type: 'string', enum: ['cliente', 'processo', 'contrato'] }, id: S, valores: { type: 'object' } }, ['entidade', 'id', 'valores']) },
  { name: 'listar_regras', description: '列出门店的“当 → 则”规则，以及每个触发器和动作支持的参数。', inputSchema: obj({}) },
  { name: 'criar_regra', description: '创建“当 → 则”规则。gatilho: { tipo, modelo_id?, etapa?, trava?, campo_id?, valor?, dias? }。acoes（最多 5 个）: { tipo: avisar|mensagem|atividade|funil|processo, para?, texto?, etapa?, modelo_id? }。可用 listar_regras 查看类型。', inputSchema: obj({ nome: S, ativa: { type: 'boolean' }, gatilho: { type: 'object' }, acoes: { type: 'array', items: { type: 'object' } } }, ['nome', 'gatilho', 'acoes']) },
  { name: 'criar_dependencia', description: '让一个流程中的某阶段等待另一个流程（任意客户）完成整体或指定阶段。该阶段会自动阻塞和解除阻塞。', inputSchema: obj({ processo_id: S, etapa_id: S, depende_processo_id: S, depende_etapa_id: S }, ['processo_id', 'etapa_id', 'depende_processo_id']) },
  { name: 'lancar_horas', description: '登记某人（user id）某天的工作时长，可关联也可不关联流程。加班会自动计算。', inputSchema: obj({ pessoa_id: S, data: { type: 'string', description: 'YYYY-MM-DD' }, minutos: { type: 'number' }, processo_id: S, etapa_id: S, descricao: S }, ['pessoa_id', 'data', 'minutos']) },
  { name: 'criar_modelo_processo', description: '创建流程模板（带天数工期和交付物的阶段），如提供则同时创建售后。', inputSchema: obj({ nome: S, descricao: S, dias_uteis: { type: 'boolean' }, etapas: { type: 'array', items: obj({ nome: S, duracao_dias: { type: 'number' }, entregaveis: { type: 'array', items: S } }, ['nome']) }, pos_venda: { type: 'array', items: obj({ tipo: S, titulo: S, dias: { type: 'number' }, mensagem: S }, ['titulo', 'dias']) } }, ['nome', 'etapas']) },
];

const exigir = (v, nome) => {
  if (!v) throw new Error(`请提供 ${nome}。`);
  return String(v);
};

export async function executarFerramentaV2(nome, a = {}) {
  const central = (visao) => {
    const c = centralPara({ authType: 'mcp', unidadeId: unidadeAtualId() }, { escopo: 'unidade' });
    return visao ? c[visao] ?? null : c;
  };
  switch (nome) {
    case 'zapflow_central':
      return central(a.visao || null);
    case 'listar_atrasados': {
      const op = central('operacional');
      return { atrasados: op.listas.atrasados, emRisco: op.listas.emRisco, gargalos: op.gargalos };
    }
    case 'vence_esta_semana':
      return { entregas: central('operacional').listas.entregasSemana };
    case 'esperando_cliente': {
      const op = central('operacional');
      return { esperandoCliente: op.listas.esperandoCliente, travados: op.listas.travados };
    }
    case 'ver_processo':
      return lerProcesso(exigir(a.processo_id, 'processo_id'));
    case 'dinheiro_do_processo':
      return dinheiroDoProcesso(exigir(a.processo_id, 'processo_id'));
    case 'abrir_processo':
      return emTransacao(() => criarProcesso({ clienteId: exigir(a.cliente_id, 'cliente_id'), modeloId: a.modelo_id || null, titulo: a.titulo || '', inicio: a.inicio || null }, AUTOR));
    case 'concluir_etapa':
      return emTransacao(() => acaoNaEtapa(exigir(a.processo_id, 'processo_id'), exigir(a.etapa_id, 'etapa_id'), { acao: 'concluir' }, AUTOR));
    case 'mudar_prazo': {
      const motivo = String(a.motivo || '').trim();
      if (!motivo) throw new Error('修改期限必须填写原因（motivo）。');
      return emTransacao(() => mudarPrazo(exigir(a.processo_id, 'processo_id'), exigir(a.etapa_id, 'etapa_id'), { campo: 'prevista', data: exigir(a.data, 'data'), motivo }, AUTOR, { podePrometido: false }));
    }
    case 'criar_compra_do_processo': {
      const pid = exigir(a.processo_id, 'processo_id');
      const sid = exigir(a.supplier_id, 'supplier_id');
      let itens = Array.isArray(a.itens) ? a.itens : [];
      if (!itens.length) {
        const sug = sugestaoDeCompra(pid).fornecedores.find((f) => f.fornecedorId === sid);
        if (!sug) throw new Error('该供应商没有此流程需要采购的商品：请提供明细（itens）。');
        itens = sug.itens.map((i) => ({ product_id: i.productId, quantidade: i.quantidade, custo_unit_cents: i.custoUnitCents }));
      }
      return emTransacao(() => criarCompraDoProcesso(pid, { supplier_id: sid, itens, etapa_id: a.etapa_id || null, previsto_em: a.previsto_em || null, observacao: '通过 MCP 创建' }, AUTOR));
    }
    case 'criar_modelo_processo': {
      const etapas = (Array.isArray(a.etapas) ? a.etapas : []).map((e) => ({ nome: e?.nome, duracao_dias: Number(e?.duracao_dias ?? 1), entregaveis: (e?.entregaveis || []).map((x) => ({ nome: String(x?.nome ?? x) })) }));
      const m = emTransacao(() => salvarModelo(null, { nome: a.nome, descricao: a.descricao || '', dias_uteis: a.dias_uteis !== false, etapas }));
      const posVenda = Array.isArray(a.pos_venda) && a.pos_venda.length ? salvarPosVendaDoModelo(m.id, a.pos_venda) : [];
      return { ...m, posVenda };
    }
    case 'listar_campos':
      return { campos: listarCampos(a.entidade || null), tipos: TIPOS_DE_CAMPO, entidades: Object.keys(ENTIDADES_DE_CAMPO) };
    case 'criar_campo':
      return criarCampo({ entidade: a.entidade, nome: a.nome, tipo: a.tipo, opcoes: a.opcoes, obrigatorio: Boolean(a.obrigatorio) });
    case 'preencher_campos':
      return salvarValores(exigir(a.entidade, 'entidade'), exigir(a.id, 'id'), a.valores || {}, { authType: 'bearer', authUser: null });
    case 'listar_regras':
      return { regras: listarRegras(), gatilhos: GATILHOS, acoes: ACOES };
    case 'criar_regra':
      return salvarRegra(null, { nome: a.nome, ativa: a.ativa !== false, gatilho: a.gatilho || {}, acoes: a.acoes || [] });
    case 'criar_dependencia':
      return emTransacao(() => criarDependencia(exigir(a.processo_id, 'processo_id'), exigir(a.etapa_id, 'etapa_id'), { depende_processo_id: exigir(a.depende_processo_id, 'depende_processo_id'), depende_etapa_id: a.depende_etapa_id || null }, AUTOR));
    case 'lancar_horas':
      return lancarHoras(exigir(a.pessoa_id, 'pessoa_id'), { data: a.data, minutos: a.minutos, processo_id: a.processo_id || null, etapa_id: a.etapa_id || null, descricao: a.descricao || '', origem: 'api' }, AUTOR);
    default:
      throw new Error(`未知工具：${nome}`);
  }
}
