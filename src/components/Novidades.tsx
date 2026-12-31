import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent as EventoPonteiro, type ReactNode } from 'react';
import { ArrowLeft, ArrowRight, Building2, Check, ListChecks, MessageCircle, MousePointerClick, Workflow, Zap } from 'lucide-react';
import { Mascote, type PoseMascote } from './Mascote';
import { abrirCortina, useBoasVindas } from '../lib/animacoes';

/**
 * "O que mudou": uma tela inteira entre o login e o painel, uma vez por edição, para quem atualizou.
 * O bonequinho apresenta cada novidade sentado na janela com a tela de verdade (foto da demo, em
 * public/novidades) e o lugar do clique marcado. O painel monta por baixo e só entra quando ela sai.
 *
 * Para lançar novidades novas: troque EDICAO e a lista, e gere as fotos de novo.
 */
export const EDICAO = '2026-12';

type Pecas = 'mesa' | 'central' | 'processos' | 'construtor';
type Novidade = {
  id: Pecas;
  pose: PoseMascote;
  fala: string;
  titulo: string;
  texto: string;
  foto: string;
  /** Onde clicar, em % da foto (1440×900): na beirada do botão, para o ponto não cobrir o texto. */
  marca: [number, number];
  rotulo: string;
  /** De que lado do ponto fica o nome do botão. */
  lado: 'direita' | 'esquerda' | 'baixo';
};

const NOVIDADES: Novidade[] = [
  {
    id: 'mesa',
    pose: 'acena',
    fala: '你的一天从这里开始！',
    titulo: '我的工作台',
    texto: '每个人打开系统就能看到与自己相关的内容：谁在等待回复、日程、阻塞事项以及销售情况。',
    foto: '/novidades/mesa.jpg',
    marca: [17.6, 28.6],
    rotulo: '我的工作台',
    lado: 'direita',
  },
  {
    id: 'central',
    pose: 'aponta',
    fala: '有多个企业吗？',
    titulo: '多企业中心',
    texto: '所有门店集中一处：看板、队列、地图和团队。一键即可进入任意门店。',
    foto: '/novidades/central.jpg',
    marca: [63.6, 31],
    rotulo: '进入门店',
    lado: 'esquerda',
  },
  {
    id: 'processos',
    pose: 'pensa',
    fala: '再也不会迷失。',
    titulo: '以客户为中心',
    texto: '已接受的提案变为合同，合同变为包含阶段、期限和校验的流程。全部都在客户档案中。',
    foto: '/novidades/processos.jpg',
    marca: [17.6, 61.2],
    rotulo: '流程',
    lado: 'direita',
  },
  {
    id: 'construtor',
    pose: 'feliz',
    fala: '还能按你的方式定制！',
    titulo: '贴合你的企业',
    texto: '自动执行的自动化、自定义字段和企业日历。你来搭建，ZapFlow 执行。',
    foto: '/novidades/construtor.jpg',
    marca: [69, 13.6],
    rotulo: '构建器',
    lado: 'baixo',
  },
];

const chave = (usuarioId: string) => `zapflow-novidades:${usuarioId}`;

/** Se a pessoa ainda tem novidades para ver (não viu esta edição e não pediu para pular nesta sessão). */
export function novidadesPendentes(usuarioId: string | number): boolean {
  const id = String(usuarioId);
  try {
    if (localStorage.getItem(chave(id)) === EDICAO) return false;
    if (sessionStorage.getItem(chave(id)) === EDICAO) return false;
    return true;
  } catch {
    return false;
  }
}
export function marcarNovidadesVistas(usuarioId: string | number) {
  try {
    localStorage.setItem(chave(String(usuarioId)), EDICAO);
  } catch {}
}
function pularNestaSessao(usuarioId: string) {
  try {
    sessionStorage.setItem(chave(usuarioId), EDICAO);
  } catch {}
}

const SAIDA_MS = 520;

export function Novidades() {
  const { fase, cortina: cortinaGeral, cortinaTela } = useBoasVindas();
  // A mesma cortina segura o painel para a primeira conta (PrimeiraConta.tsx): aí esta tela fica fora.
  const cortina = cortinaTela === 'novidades' ? cortinaGeral : null;
  const [saindo, setSaindo] = useState(false);
  const [i, setI] = useState(0);
  const palco = useRef<HTMLDivElement | null>(null);
  const usuario = useRef<string | null>(null);
  if (cortina) usuario.current = cortina;

  const visivel = Boolean(cortina) || saindo;
  // O conteúdo entra quando as boas-vindas começam a sair (o fundo é o mesmo, então a troca não se vê).
  const conteudo = visivel && fase !== 'mostrando';

  useEffect(() => {
    if (cortina) {
      setI(0);
      setSaindo(false);
    }
  }, [cortina]);

  const fechar = useCallback((vista: boolean) => {
    const id = usuario.current;
    if (!id) return;
    if (vista) marcarNovidadesVistas(id);
    else pularNestaSessao(id);
    setSaindo(true);
    abrirCortina(); // o painel já começa a entrar por baixo enquanto esta tela sai
    window.setTimeout(() => setSaindo(false), SAIDA_MS);
  }, []);

  const ultima = i === NOVIDADES.length - 1;
  const ir = useCallback((n: number) => setI(Math.max(0, Math.min(NOVIDADES.length - 1, n))), []);
  const avancar = useCallback(() => (ultima ? fechar(true) : ir(i + 1)), [ultima, fechar, ir, i]);

  useEffect(() => {
    if (!conteudo || saindo) return;
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape') fechar(false);
      else if (e.key === 'ArrowRight') ir(i + 1);
      else if (e.key === 'ArrowLeft') ir(i - 1);
      else if (e.key === 'Enter' && (e.target as HTMLElement | null)?.tagName !== 'BUTTON') avancar();
    };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [conteudo, saindo, i, ir, fechar, avancar]);

  // Profundidade: a janela e as peças andam um pouco com o mouse, cada uma no seu plano.
  const mover = (e: EventoPonteiro) => {
    const el = palco.current;
    if (!el || e.pointerType !== 'mouse') return;
    el.style.setProperty('--px', ((e.clientX / window.innerWidth) * 2 - 1).toFixed(3));
    el.style.setProperty('--py', ((e.clientY / window.innerHeight) * 2 - 1).toFixed(3));
  };

  if (!visivel) return null;
  const n = NOVIDADES[i];
  return (
    <div
      ref={palco}
      className={`nv ${conteudo ? 'is-aberta' : ''} ${saindo ? 'is-saindo' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="nv-titulo"
      onPointerMove={mover}
    >
      <div className="bv-aurora" aria-hidden="true">
        <i className="bv-mancha bv-mancha-1" />
        <i className="bv-mancha bv-mancha-2" />
        <i className="bv-mancha bv-mancha-3" />
      </div>
      <div className="bv-pontos" aria-hidden="true" />

      {conteudo && (
        <div className="nv-tudo" tabIndex={-1} ref={(el) => el?.focus({ preventScroll: true })}>
          <header className="nv-topo">
            <span className="nv-marca">
              <Mascote pose="normal" tamanho={26} seguirMouse={false} />
              <b>ZapFlow</b>
              <span>十二月新功能</span>
            </span>
            <button type="button" className="nv-pular" onClick={() => fechar(false)}>
              跳过
            </button>
          </header>

          <div className="nv-cabeca">
            <h1 id="nv-titulo" key={`t-${n.id}`} className="nv-titulo">
              {n.titulo}
            </h1>
            <p key={`p-${n.id}`} className="nv-desc">
              {n.texto}
            </p>
          </div>

          <div className="nv-cena">
            <div className="nv-boneco">
              <Mascote key={n.pose} pose={n.pose} tamanho={104} className="entra" />
              <span key={`f-${n.id}`} className="nv-fala">
                {n.fala}
              </span>
            </div>

            <Janela n={n} i={i} />

            <div key={`pc-${n.id}`} className={`nv-pecas nv-pecas-${n.id}`} aria-hidden="true">
              <PecasDe id={n.id} />
            </div>
          </div>

          <footer className="nv-pe">
            <div className="nv-pe-lado">
              {i > 0 && (
                <button type="button" className="nv-btn nv-btn-ghost" onClick={() => ir(i - 1)}>
                  <ArrowLeft size={16} /> 返回
                </button>
              )}
            </div>
            <div className="nv-passos" role="tablist" aria-label="新功能">
              {NOVIDADES.map((x, k) => (
                <button
                  key={x.id}
                  type="button"
                  role="tab"
                  aria-selected={k === i}
                  aria-label={x.titulo}
                  className={k < i ? 'feito' : k === i ? 'atual' : ''}
                  onClick={() => ir(k)}
                >
                  <i />
                </button>
              ))}
              <span className="nv-conta">
                {i + 1} / {NOVIDADES.length}
              </span>
            </div>
            <div className="nv-pe-lado nv-pe-dir">
              <button type="button" className="nv-btn nv-btn-acao" onClick={avancar}>
                {ultima ? '开始使用' : '下一步'} {ultima ? <Check size={16} /> : <ArrowRight size={16} />}
              </button>
            </div>
          </footer>
        </div>
      )}
    </div>
  );
}

/** A janela com a tela de verdade: as fotos trocam por cima uma da outra e o lugar do clique pulsa. */
function Janela({ n, i }: { n: Novidade; i: number }) {
  const caixa = useRef<HTMLDivElement | null>(null);
  const [desce, setDesce] = useState(0);

  // A janela mostra o alto da tela; se o clique fica mais embaixo, a foto sobe até ele aparecer.
  useLayoutEffect(() => {
    const el = caixa.current;
    if (!el) return;
    const medir = () => {
      const alturaFoto = (el.clientWidth * 900) / 1440;
      const y = (n.marca[1] / 100) * alturaFoto;
      setDesce(Math.max(0, Math.min(alturaFoto - el.clientHeight, y - el.clientHeight * 0.6)));
    };
    medir();
    const ro = new ResizeObserver(medir);
    ro.observe(el);
    return () => ro.disconnect();
  }, [n]);

  return (
    <div className="nv-janela">
      <div className="nv-janela-barra" aria-hidden="true">
        <i />
        <i />
        <i />
        <span>zapflow</span>
      </div>
      <div className="nv-tela" ref={caixa}>
        <div className="nv-foto" style={{ transform: `translateY(${-desce}px)` }}>
          {NOVIDADES.map((x, k) => (
            <img
              key={x.id}
              src={x.foto}
              alt={k === i ? `屏幕：${x.titulo}` : ''}
              aria-hidden={k !== i}
              className={k === i ? 'is-atual' : ''}
              style={{ transformOrigin: `${x.marca[0]}% ${x.marca[1]}%` }}
              draggable={false}
            />
          ))}
          <span key={`m-${n.id}`} className={`nv-alvo rotulo-${n.lado}`} style={{ left: `${n.marca[0]}%`, top: `${n.marca[1]}%` }}>
            <i className="nv-alvo-onda" />
            <i className="nv-alvo-onda nv-alvo-onda-2" />
            <i className="nv-alvo-ponto" />
            <span className="nv-alvo-rotulo">
              <MousePointerClick size={14} /> {n.rotulo}
            </span>
          </span>
        </div>
      </div>
    </div>
  );
}

const CHIP: Record<Pecas, { icone: ReactNode; texto: string }> = {
  mesa: { icone: <MessageCircle size={13} />, texto: '1 个新对话' },
  central: { icone: <Building2 size={13} />, texto: '3 个门店' },
  processos: { icone: <ListChecks size={13} />, texto: '7 个按时' },
  construtor: { icone: <Workflow size={13} />, texto: '无代码' },
};

/** Peças de interface que flutuam em volta da janela, no estilo do próprio ZapFlow. */
function PecasDe({ id }: { id: Pecas }) {
  const esquerda: Record<Pecas, ReactNode> = {
    mesa: (
      <div className="nv-peca nv-peca-clara">
        <span className="nv-avatar">ZM</span>
        <span className="nv-peca-txt">
          <b>张明</b>
          <small>等待回复</small>
        </span>
        <span className="nv-pilula nv-pilula-alerta">8 天</span>
      </div>
    ),
    central: (
      <div className="nv-peca nv-peca-clara nv-peca-lista">
        <span>
          <i className="nv-bolinha verde" /> 总店 <small>1 个等待中</small>
        </span>
        <span>
          <i className="nv-bolinha ambar" /> 中心分店 <small>正常</small>
        </span>
        <span>
          <i className="nv-bolinha verde" /> 北部分店 <small>正常</small>
        </span>
      </div>
    ),
    processos: (
      <div className="nv-peca nv-peca-clara nv-peca-fluxo">
        <span className="feito">
          <Check size={12} /> 提案已接受
        </span>
        <span className="feito">
          <Check size={12} /> 合同
        </span>
        <span className="agora">
          <i /> 流程
        </span>
      </div>
    ),
    construtor: (
      <div className="nv-peca nv-peca-clara nv-peca-regra">
        <span>
          <small>当</small>客户接受提案时
        </span>
        <span>
          <small>则</small>打开流程
        </span>
        <span className="nv-chave" />
      </div>
    ),
  };
  const direita: Record<Pecas, ReactNode> = {
    mesa: (
      <div className="nv-peca nv-peca-escura">
        <small>本月现金</small>
        <b>¥ 9.6 万</b>
        <svg viewBox="0 0 140 40" className="nv-linha">
          <path d="M2 34 C 22 30, 30 22, 46 24 S 74 12, 90 16 S 118 6, 136 4" />
          <circle cx="136" cy="4" r="3.5" />
        </svg>
      </div>
    ),
    central: (
      <div className="nv-peca nv-peca-escura">
        <small>月度目标</small>
        <b>118%</b>
        <span className="nv-barras">
          <i style={{ height: '40%' }} />
          <i style={{ height: '62%' }} />
          <i style={{ height: '55%' }} />
          <i style={{ height: '80%' }} />
          <i style={{ height: '100%' }} className="on" />
        </span>
      </div>
    ),
    processos: (
      <div className="nv-peca nv-peca-escura">
        <small>网站项目</small>
        <b>第 3 步 / 共 5 步</b>
        <span className="nv-etapas">
          <i className="on" />
          <i className="on" />
          <i className="on" />
          <i />
          <i />
        </span>
      </div>
    ),
    construtor: (
      <div className="nv-peca nv-peca-escura nv-peca-raio">
        <Zap size={16} />
        <span>
          <small>自动化</small>
          <b>已开启</b>
        </span>
      </div>
    ),
  };
  return (
    <>
      <div className="nv-peca-pos nv-pos-esq">{esquerda[id]}</div>
      <div className="nv-peca-pos nv-pos-dir">{direita[id]}</div>
      <div className="nv-peca-pos nv-pos-chip">
        <span className="nv-chip-flut">
          {CHIP[id].icone} {CHIP[id].texto}
        </span>
      </div>
    </>
  );
}
