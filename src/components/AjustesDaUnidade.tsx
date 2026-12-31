// Configurações › Esta unidade (R5): o gestor da unidade cuida do endereço, da área atendida e da
// meta do mês. O nome só o dono muda. Quem não gerencia a equipe vê, sem poder mudar (e sem a meta).
import { useEffect, useState } from 'react';
import { CalendarClock, MapPin, MessageSquare, Plug, Scale, Target } from 'lucide-react';
import { chamar } from '../lib/processos';
import { buscarCep, digitosDoCep, mascaraCep } from '../lib/cep';

type Unidade = { id: string; nome: string; cep: string; endereco: string; cidade: string; uf: string; raioKm: number; metaMes: number | null; principal: boolean };
type Resposta = { unidade: Unidade; empresa: string; podeEditar: boolean; podeRenomear: boolean };
type Form = { nome: string; cep: string; endereco: string; cidade: string; uf: string; raioKm: string; metaMes: string };

const paraForm = (u: Unidade): Form => ({
  nome: u.nome,
  cep: mascaraCep(u.cep || ''),
  endereco: u.endereco || '',
  cidade: u.cidade || '',
  uf: u.uf || '',
  raioKm: String(u.raioKm ?? 10),
  metaMes: u.metaMes ? String(u.metaMes) : '',
});

export function AjustesDaUnidade({ onToast, irPara }: { onToast: (m: string) => void; irPara: (aba: 'provedores' | 'travas' | 'regras', grupo?: string) => void }) {
  const [r, setR] = useState<Resposta | null>(null);
  const [f, setF] = useState<Form | null>(null);
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    chamar<Resposta>('/api/rede/unidade-atual/ajustes').then(
      (x) => {
        setR(x);
        setF(paraForm(x.unidade));
      },
      (e) => setErro(e instanceof Error ? e.message : '加载失败。')
    );
  }, []);

  if (!r || !f) return <p className="cab-vazio">{erro || '加载中…'}</p>;
  const pode = r.podeEditar;
  const mudou = JSON.stringify(f) !== JSON.stringify(paraForm(r.unidade));
  const campo = (k: keyof Form) => ({ value: f[k], onChange: (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value }), disabled: !pode || ocupado });

  const completarPeloCep = async () => {
    if (digitosDoCep(f.cep).length !== 8) return;
    try {
      const e = await buscarCep(f.cep);
      setF((v) => (v ? { ...v, endereco: v.endereco || e.endereco, cidade: e.cidade || v.cidade, uf: e.uf || v.uf } : v));
    } catch {
      /* CEP não achado: a pessoa preenche */
    }
  };

  const salvar = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setOcupado(true);
    setErro('');
    try {
      const corpo: Record<string, unknown> = {
        cep: digitosDoCep(f.cep),
        endereco: f.endereco,
        cidade: f.cidade,
        uf: f.uf,
        raioKm: Number(f.raioKm) || 10,
        metaMes: Number(String(f.metaMes).replace(/\./g, '').replace(',', '.')) || 0,
      };
      if (r.podeRenomear) corpo.nome = f.nome;
      const x = await chamar<Resposta>('/api/rede/unidade-atual/ajustes', { method: 'PATCH', body: corpo });
      setR(x);
      setF(paraForm(x.unidade));
      onToast('门店设置已保存');
    } catch (e) {
      setErro(e instanceof Error ? e.message : '无法保存。');
    } finally {
      setOcupado(false);
    }
  };

  return (
    <div className="au">
      <form className="au-card" onSubmit={salvar}>
        <header className="au-cab">
          <div>
            <span className="au-kicker">{r.empresa || '门店'}</span>
            <h2>{r.unidade.nome}</h2>
          </div>
          {!pode && <span className="au-so-ver">只有所有者或本门店管理者可以修改这些数据。</span>}
        </header>

        <fieldset className="au-grade" disabled={!pode || ocupado}>
          <label className="au-largo">
            <span>门店名称</span>
            <input className="input" {...campo('nome')} disabled={!r.podeRenomear || ocupado} title={r.podeRenomear ? undefined : '只有所有者可以修改名称'} />
          </label>
          <label>
            <span>邮编</span>
            <input className="input" inputMode="numeric" {...campo('cep')} onChange={(e) => setF({ ...f, cep: mascaraCep(e.target.value) })} onBlur={completarPeloCep} placeholder="00000-000" />
          </label>
          <label className="au-largo">
            <span>地址</span>
            <input className="input" {...campo('endereco')} placeholder="街道、门牌号、区县" />
          </label>
          <label>
            <span>城市</span>
            <input className="input" {...campo('cidade')} />
          </label>
          <label className="au-curto">
            <span>省份</span>
            <input className="input" maxLength={2} {...campo('uf')} onChange={(e) => setF({ ...f, uf: e.target.value.toUpperCase() })} />
          </label>
          <label>
            <span>
              <MapPin size={13} aria-hidden /> 服务区域（半径，公里）
            </span>
            <input className="input num" inputMode="decimal" {...campo('raioKm')} />
          </label>
          {r.unidade.metaMes !== null && (
            <label>
              <span>
                <Target size={13} aria-hidden /> 月度目标（¥）
              </span>
              <input className="input num" inputMode="decimal" {...campo('metaMes')} placeholder="无目标" />
            </label>
          )}
        </fieldset>

        {erro && <p className="proposal-error" role="alert">{erro}</p>}
        {pode && (
          <div className="pg-form-acoes">
            <button className="pg-btn" type="button" disabled={!mudou || ocupado} onClick={() => setF(paraForm(r.unidade))}>
              撤销
            </button>
            <button className="pg-btn is-primario" type="submit" disabled={!mudou || ocupado}>
              保存
            </button>
          </div>
        )}
      </form>

      <section className="au-atalhos" aria-label="本门店的其他设置">
        <h3>同属本门店的设置</h3>
        <button type="button" onClick={() => irPara('provedores', 'whatsapp')}>
          <MessageSquare size={16} aria-hidden />
          <span>
            <strong>WhatsApp 号码</strong>
            <small>每个门店连接自己的号码。</small>
          </span>
        </button>
        <button type="button" onClick={() => irPara('provedores', 'ia')}>
          <Plug size={16} aria-hidden />
          <span>
            <strong>连接</strong>
            <small>AI、语音、收款和邮箱：使用企业默认或门店设置。</small>
          </span>
        </button>
        <button type="button" onClick={() => irPara('travas')}>
          <CalendarClock size={16} aria-hidden />
          <span>
            <strong>发送时间与限制</strong>
            <small>门店何时回复以及每天发送多少。</small>
          </span>
        </button>
        <button type="button" onClick={() => irPara('regras')}>
          <Scale size={16} aria-hidden />
          <span>
            <strong>工作规则</strong>
            <small>企业允许门店调整的内容。</small>
          </span>
        </button>
      </section>
    </div>
  );
}
