// Ficha da empresa: em capítulos, com o crachá ao vivo do que os agentes vão ler.
import React, { useState } from 'react';
import { Ban, Check, Plus, RotateCcw, X } from 'lucide-react';
import type { CompanyProfile } from '../types';

const TONS = ['亲切', '直接', '顾问式', '轻松', '正式', '专业'];

const CAMPOS: { k: keyof CompanyProfile; rotulo: string }[] = [
  { k: 'companyName', rotulo: '名称' },
  { k: 'segment', rotulo: '行业' },
  { k: 'whatWeDo', rotulo: '业务' },
  { k: 'whoWeServe', rotulo: '目标客户' },
  { k: 'toneOfVoice', rotulo: '语气' },
  { k: 'businessHours', rotulo: '营业时间' },
  { k: 'differentials', rotulo: '优势' },
  { k: 'serviceRules', rotulo: '服务规则' },
];

const vazio = (v: unknown) => (Array.isArray(v) ? v.length === 0 : !String(v ?? '').trim());

function mesmo(a: CompanyProfile, b?: CompanyProfile) {
  const chaves: (keyof CompanyProfile)[] = ['companyName', 'segment', 'whatWeDo', 'whoWeServe', 'differentials', 'toneOfVoice', 'serviceRules', 'businessHours', 'blacklist', 'forbiddenJargon'];
  return chaves.filter((k) => JSON.stringify(a[k] ?? (Array.isArray(a[k]) ? [] : '')) !== JSON.stringify(b?.[k] ?? (Array.isArray(a[k]) ? [] : ''))).length;
}

function Capitulo({ n, titulo, sobre, children }: { n: string; titulo: string; sobre: string; children: React.ReactNode }) {
  return (
    <section className="fe-cap">
      <header>
        <span className="fe-cap-n">{n}</span>
        <div>
          <h3>{titulo}</h3>
          <p>{sobre}</p>
        </div>
      </header>
      <div className="fe-cap-campos">{children}</div>
    </section>
  );
}

function Etiquetas({ itens, tipo, placeholder, onAdd, onDel }: { itens: string[]; tipo: 'nunca' | 'evita'; placeholder: string; onAdd: (v: string) => void; onDel: (v: string) => void }) {
  const [rasc, setRasc] = useState('');
  const add = () => {
    if (rasc.trim()) onAdd(rasc.trim());
    setRasc('');
  };
  return (
    <div className={`fe-etiquetas is-${tipo}`}>
      {itens.map((i) => (
        <span key={i} className="fe-etiqueta">
          {tipo === 'nunca' && <Ban size={12} />} {i}
          <button type="button" aria-label={`移除 ${i}`} onClick={() => onDel(i)}>
            <X size={12} />
          </button>
        </span>
      ))}
      <span className="fe-etiqueta-nova">
        <input
          value={rasc}
          placeholder={placeholder}
          onChange={(e) => setRasc(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ',') {
              e.preventDefault();
              add();
            } else if (e.key === 'Backspace' && !rasc && itens.length) onDel(itens[itens.length - 1]);
          }}
          onBlur={add}
        />
        <Plus size={13} aria-hidden />
      </span>
    </div>
  );
}

export function FichaEmpresa({
  perfil,
  setPerfil,
  original,
  salvando,
  onSalvar,
}: {
  perfil: CompanyProfile;
  setPerfil: React.Dispatch<React.SetStateAction<CompanyProfile>>;
  original?: CompanyProfile;
  salvando: boolean;
  onSalvar: () => void;
}) {
  const muda = <K extends keyof CompanyProfile>(k: K, v: CompanyProfile[K]) => setPerfil((p) => ({ ...p, [k]: v }));
  const lista = (k: 'blacklist' | 'forbiddenJargon') => ({
    onAdd: (v: string) => setPerfil((p) => ({ ...p, [k]: p[k].includes(v) ? p[k] : [...p[k], v] })),
    onDel: (v: string) => setPerfil((p) => ({ ...p, [k]: p[k].filter((x) => x !== v) })),
  });
  const faltam = CAMPOS.filter((c) => vazio(perfil[c.k]));
  const pct = Math.round(((CAMPOS.length - faltam.length) / CAMPOS.length) * 100);
  const mudou = mesmo(perfil, original);
  const tonsAtivos = perfil.toneOfVoice.split(/\s*,\s*|\s+e\s+/i).map((t) => t.trim().toLowerCase()).filter(Boolean);
  const alternaTom = (t: string) => {
    const tem = tonsAtivos.includes(t.toLowerCase());
    const novos = tem ? tonsAtivos.filter((x) => x !== t.toLowerCase()) : [...tonsAtivos, t.toLowerCase()];
    const txt = novos.map((x) => x[0].toUpperCase() + x.slice(1)).join(', ');
    muda('toneOfVoice', txt);
  };
  const nome = perfil.companyName.trim() || '你的企业';
  const iniciais = nome.split(/\s+/).slice(0, 2).map((p) => p[0]).join('').toUpperCase();
  const R = 26;
  const C = 2 * Math.PI * R;

  return (
    <div className="fe">
      <div className="fe-form">
        <Capitulo n="01" titulo="企业简介" sobre="名称会显示在操作界面顶部，也是智能体自我介绍时使用的名称。">
          <div className="fe-dupla">
            <label className="fe-campo">
              <span>名称</span>
              <input value={perfil.companyName} placeholder="极光工作室、第一诊所…" onChange={(e) => muda('companyName', e.target.value)} />
            </label>
            <label className="fe-campo">
              <span>行业</span>
              <input value={perfil.segment} placeholder="牙科、电子商务、法律服务…" onChange={(e) => muda('segment', e.target.value)} />
            </label>
          </div>
          <label className="fe-campo">
            <span>销售或提供的服务</span>
            <textarea rows={3} value={perfil.whatWeDo} placeholder="用几行话说明，就像向客户介绍一样。" onChange={(e) => muda('whatWeDo', e.target.value)} />
          </label>
        </Capitulo>

        <Capitulo n="02" titulo="目标客户" sobre="有了这些信息，智能体就知道该主动联系谁，以及围绕什么痛点沟通。">
          <label className="fe-campo">
            <span>理想客户及你解决的痛点</span>
            <textarea rows={3} value={perfil.whoWeServe} placeholder="例如：因回复慢而流失患者的诊所老板。" onChange={(e) => muda('whoWeServe', e.target.value)} />
          </label>
          <label className="fe-campo">
            <span>真实优势与保障</span>
            <textarea rows={2} value={perfil.differentials} placeholder="只有你能提供的，不夸大。" onChange={(e) => muda('differentials', e.target.value)} />
          </label>
        </Capitulo>

        <Capitulo n="03" titulo="说话方式" sobre="在 WhatsApp 中的对话风格。点击选择或自行填写。">
          <div className="fe-campo">
            <span>语气</span>
            <div className="fe-tons">
              {TONS.map((t) => (
                <button key={t} type="button" className={tonsAtivos.includes(t.toLowerCase()) ? 'is-on' : ''} aria-pressed={tonsAtivos.includes(t.toLowerCase())} onClick={() => alternaTom(t)}>
                  {t}
                </button>
              ))}
            </div>
            <input value={perfil.toneOfVoice} placeholder="或自行描述：顾问式、不过分正式…" onChange={(e) => muda('toneOfVoice', e.target.value)} />
          </div>
          <label className="fe-campo">
            <span>服务时间</span>
            <input value={perfil.businessHours} placeholder="周一至周五 9:00–18:00 · 周六 9:00–13:00" onChange={(e) => muda('businessHours', e.target.value)} />
          </label>
        </Capitulo>

        <Capitulo n="04" titulo="禁止事项" sobre="边界。智能体不会谈论、承诺或触及这里的任何内容。">
          <div className="fe-campo">
            <span>禁止话题</span>
            <Etiquetas itens={perfil.blacklist} tipo="nunca" placeholder="政治、竞争对手…（回车）" {...lista('blacklist')} />
          </div>
          <div className="fe-campo">
            <span>企业不使用的词语</span>
            <Etiquetas itens={perfil.forbiddenJargon} tipo="evita" placeholder="在吗、错过就没了…（回车）" {...lista('forbiddenJargon')} />
          </div>
          <label className="fe-campo">
            <span>接待规则</span>
            <textarea rows={3} value={perfil.serviceRules} placeholder="未查看日程前不承诺期限；投诉转人工…" onChange={(e) => muda('serviceRules', e.target.value)} />
          </label>
        </Capitulo>
      </div>

      <aside className="fe-lado">
        <div className="fe-cracha">
          <span className="fe-cracha-furo" aria-hidden />
          <span className="fe-cracha-sobre">你的智能体读取的内容</span>
          <div className="fe-cracha-topo">
            <div className="fe-cracha-mono">{iniciais}</div>
            <div>
              <strong>{nome}</strong>
              <small>{perfil.segment || '行业'}</small>
            </div>
          </div>
          <dl>
            <div><dt>Vende</dt><dd className={!perfil.whatWeDo ? 'is-vazio' : ''}>{perfil.whatWeDo || '尚未填写'}</dd></div>
            <div><dt>面向</dt><dd className={!perfil.whoWeServe ? 'is-vazio' : ''}>{perfil.whoWeServe || '尚未填写'}</dd></div>
            <div><dt>Fala</dt><dd className={!perfil.toneOfVoice ? 'is-vazio' : ''}>{perfil.toneOfVoice || '自由语气'}</dd></div>
            <div><dt>Atende</dt><dd className={!perfil.businessHours ? 'is-vazio' : ''}>{perfil.businessHours || '任意时间'}</dd></div>
          </dl>
          {(perfil.blacklist.length > 0 || perfil.forbiddenJargon.length > 0) && (
            <div className="fe-cracha-nunca">
              <span>禁止</span>
              <div>
                {[...perfil.blacklist, ...perfil.forbiddenJargon].slice(0, 8).map((i) => (
                  <em key={i}>{i}</em>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="fe-pronta">
          <svg width="64" height="64" viewBox="0 0 64 64" aria-hidden>
            <circle cx="32" cy="32" r={R} className="fe-anel-fundo" />
            <circle cx="32" cy="32" r={R} className="fe-anel" strokeDasharray={C} strokeDashoffset={C * (1 - pct / 100)} transform="rotate(-90 32 32)" />
          </svg>
          <div>
            <strong>{pct}% 已完成</strong>
            <p>{faltam.length ? <>还缺：{faltam.map((f) => f.rotulo).join(', ')}。</> : '智能体需要了解的信息已齐全。'}</p>
          </div>
        </div>
      </aside>

      <div className={`fe-barra ${mudou ? 'is-on' : ''}`} aria-hidden={!mudou}>
        <span>
          {mudou === 1 ? '你修改了 1 个字段' : `你修改了 ${mudou} 个字段`}
        </span>
        <button type="button" className="fe-desfazer" tabIndex={mudou ? 0 : -1} onClick={() => original && setPerfil({ ...perfil, ...original, blacklist: original.blacklist || [], forbiddenJargon: original.forbiddenJargon || [] })}>
          <RotateCcw size={14} /> 撤销
        </button>
        <button type="button" className="fe-salvar" tabIndex={mudou ? 0 : -1} disabled={salvando} onClick={onSalvar}>
          <Check size={15} /> {salvando ? '正在保存…' : '保存资料'}
        </button>
      </div>
    </div>
  );
}
