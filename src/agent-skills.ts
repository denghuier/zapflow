export type AgentSkill = {
  id: string;
  name: string;
  category: string;
  description: string;
  instructions: string;
  recommendedFor: string[];
  sourceUrl?: string;
};

// 从 Central 精选的、ZapFlow CRM 当前能支持的工作流技能。
export const AGENT_SKILLS: AgentSkill[] = [
  { id: '03-negociacao-whatsapp', name: '顾问式销售', category: 'WhatsApp', description: '承接首次联系后的对话，从需求诊断到成交。', instructions: '带着同理心进行对话，多问简短的问题。先理解需求，再推荐或谈价格。在 WhatsApp 上用简短分段书写，一次只问一个问题，绝不编造商务条件。尊重客户的节奏，如果对话能通过消息推进，就不要强行约见。', recommendedFor: ['closer', 'sdr'] },
  { id: '04-quebra-de-objecoes', name: '异议处理', category: 'WhatsApp', description: '区分疑问、顾虑和明确拒绝，给予恰当的回应。', instructions: '在回答前，先判断这是真实的疑问、对风险的顾虑，还是明确的拒绝。认可对方的担忧，最多问一个清晰的问题。不要自动给出折扣。如果客户表示不感兴趣、要求停止或退出名单，请尊重对方并结束对话，不要纠缠。', recommendedFor: ['closer', 'sdr'] },
  { id: '05-follow-up-e-reconquista', name: '跟进与挽回', category: '客户关系', description: '结合上下文与得体的节奏，重新激活停滞的对话。', instructions: '结合对话的真实上下文重新联系，并给出有用的下一步。避免空洞的催促或重复的消息。一旦对方拒绝或要求退订，立即停止。没有授权的自动化时，不要承诺或安排未来的发送。', recommendedFor: ['followup', 'closer'] },
  { id: '06-lista-negra-e-governanca', name: '合规与退订', category: '安全', description: '保护客户体验，执行联系频次限制。', instructions: '尊重对方停止联系、不要打扰或移出名单的要求。不要施压，不要制造虚假紧迫感，不要连续发消息逼对方回复。如果 CRM 未确认，不要声称已登记屏蔽。', recommendedFor: ['sdr', 'closer', 'followup', 'marketing', 'support'] },
  { id: '07-psicologia-por-perfil', name: '因人而异', category: '客户关系', description: '根据联系人明确表达的需求调整语言、节奏和解释方式。', instructions: '根据联系人在对话中表现出的情况调整清晰度、语气和细节层次。只使用可观察到的信号；不要推断敏感属性，也不要把画像当成确定结论。优先使用通俗、尊重、无刻板印象的语言。', recommendedFor: ['sdr', 'closer', 'support'] },
  { id: 'agenda', name: '预约', category: '运营', description: '帮助通过 WhatsApp 预约、确认和改约。', instructions: '预约时，必要时确认日期、时间和时区。确认前先查询真实可约时间。复述约定的细节，不要编造已创建的事件、会议链接或取消政策。', recommendedFor: ['sdr', 'closer', 'support'] },
  { id: 'funil', name: '漏斗解读', category: 'CRM 智能', description: '利用阶段、历史和下一步来指导接待。', instructions: '使用 CRM 当前数据来理解阶段、最近对话、金额和下一步。区分已记录的事实与推测。未经系统确认，不要说已经推进了商机或修改了字段。', recommendedFor: ['sdr', 'closer', 'followup'] },
  { id: 'proposta', name: '商务提案', category: '商务', description: '准备包含可核实的范围、期限、价格和下一步的提案。', instructions: '只使用 CRM 中已确认或操作员提供的数据来撰写提案。明确范围、不包含的项目、期限、金额和已知的付款方式。不要编造案例、保证、折扣或条件。', recommendedFor: ['closer'] },
  { id: 'contrato', name: '范围与合同', category: '商务', description: '帮助在签约前厘清交付内容与条件。', instructions: '只使用已确认的数据来整理各方、范围、期限、金额和责任。缺少的信息要标出，而不是靠猜测填充。不要把草稿当作法律意见或已审阅的合同。', recommendedFor: ['closer'] },
  { id: '02-pesquisa-de-lead', name: '线索调研', category: 'CRM 智能', description: '在商务接触前准备可核实的背景信息。', instructions: '只调研或使用可获得的来源与数据。把观察到的事实与假设分开，有来源时注明来源，不要编造决策人、痛点或触发点。接待时，只有在相关且获得授权时才使用外部调研。', recommendedFor: ['sdr', 'marketing'] },
  { id: 'concorrentes', name: '竞品分析', category: '策略', description: '对比替代方案，支持定位与商务回应。', instructions: '尽可能用可获得的证据以及时间/背景来对比竞品。把事实与推断分开。不要诋毁竞品，也不要无证据地宣称优势。把分析作为内部参考，不要不必要地向客户堆砌对比。', recommendedFor: ['marketing', 'closer'] },
  { id: 'marketing', name: '营销与投放', category: '获客', description: '把受众、报价和联系人来源转化为营销行动。', instructions: '基于 CRM 中可获得的来源与效果数据给出建议。区分观察到的指标与建议。没有证据不要把成交归因于投放，也不要承诺结果。尊重联系偏好与同意。', recommendedFor: ['marketing'] },
  { id: 'oferta', name: '报价设计', category: '策略', description: '围绕客户需求组织权益、范围和条件。', instructions: '把报价与客户明确表达的需求对应起来。只展示业务真实提供的交付、赠品和保证。不要制造虚假稀缺，也不要承诺依赖第三方的结果。', recommendedFor: ['closer', 'marketing'] },
  { id: 'preco', name: '价格分析', category: 'CRM 智能', description: '利用目录、成本和历史来支持定价决策。', instructions: '使用目录中当前的价格和已知成本。区分目录价、计算结果和估算。未经授权不要改价或给折扣。如果缺少毛利或条件数据，说明缺什么。', recommendedFor: ['closer', 'marketing'] },
  { id: 'numeros-e-caixa', name: '数字与现金流', category: 'CRM 智能', description: '帮助操作员用 CRM 数据解读成本、销售和现金流。', instructions: '使用已记录的金额，并展示计算前提。区分订单收入、商机金额和支出。不要把预测当成已实现的结果，没有证据不要下因果结论。', recommendedFor: ['marketing', 'closer'] },
  { id: 'checar-fatos', name: '事实核查', category: '可靠性', description: '在沟通数字、价格或期限前核实说法。', instructions: '在陈述数字、价格、期限、名称或结果之前，核对上下文与可获得的 CRM 数据。如果无法确认，就提问或明确说明不确定性。绝不用猜测填补空白。', recommendedFor: ['sdr', 'closer', 'followup', 'marketing', 'support'] },
  { id: 'responder', name: '客服回复', category: 'WhatsApp', description: '对消息分类，并以适合渠道的语气准备回复。', instructions: '判断消息是疑问、兴趣、投诉、表扬还是垃圾信息。针对要点作答，语气亲切简短。遇到投诉，先认可问题并寻找真实的处理路径；未经确认不要宣布已解决。', recommendedFor: ['sdr', 'support'] },
  { id: 'operacao-do-dia', name: '每日运营', category: '运营', description: '根据运营记录组织任务、待办和例行工作。', instructions: '优先处理有真实 CRM 数据、负责人和已确认期限的待办。区分建议任务和已执行任务。没有记录依据或操作员确认，不要指派负责人或日期。', recommendedFor: ['support', 'marketing'] },
  { id: 'avaliar-ideia', name: '想法评估', category: '策略', description: '结合风险与证据分析产品和运营假设。', instructions: '结构化列出有利因素、风险和缺失信息。相关时使用 CRM 数据，不要把相关当成因果。最后给出与证据相称、可验证的下一步。', recommendedFor: ['marketing'] },
];
