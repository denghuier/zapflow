import React, { useEffect, useRef, useState } from 'react';
import { AtSign, Bell, Camera, Eye, KeyRound, LogOut, Moon, Settings2, Sun, Trash2, X } from 'lucide-react';
import { Avatar } from './ui/Kit';
import { IconeCargo } from './IconeCargo';
import { carregarEu, useEu } from '../lib/rede';
import { carregarFotos } from '../lib/fotos';
import { BackupUnidade } from './BackupUnidade';
import { definirAnimacoes, useAnimacoes } from '../lib/animacoes';

type Perfil = {
  id: string;
  nome: string;
  email: string;
  dono: boolean;
  foto: string | null;
  telefone: string;
  assinatura: string;
  cargos: { id: string; nome: string; icone: string; cor: string }[];
  nivel: number | null;
  verValores: boolean;
  unidades: { id: string; nome: string }[];
};

const NOME_ALCANCE: Record<string, string> = { meus: '仅本人', equipe: '你及你的团队', unidade: '整个门店' };
const NOME_MODULO: Record<string, string> = { conversas: '对话', clientes: '客户', funil: '销售漏斗', propostas: '提案', contratos: '合同', processos: '流程', agenda: '日程' };

/** Reduz a foto para 320×320 (corte quadrado no centro) antes de enviar. */
function prepararFoto(arquivo: File): Promise<string> {
  return new Promise((ok, falha) => {
    const img = new Image();
    const url = URL.createObjectURL(arquivo);
    img.onload = () => {
      const lado = Math.min(img.width, img.height);
      const c = document.createElement('canvas');
      c.width = c.height = 320;
      c.getContext('2d')!.drawImage(img, (img.width - lado) / 2, (img.height - lado) / 2, lado, lado, 0, 0, 320, 320);
      URL.revokeObjectURL(url);
      ok(c.toDataURL('image/jpeg', 0.88));
    };
    img.onerror = () => falha(new Error('无法读取该图片。'));
    img.src = url;
  });
}

async function chamar<T>(url: string, method: string, body?: unknown): Promise<T> {
  const r = await fetch(url, { method, headers: body ? { 'Content-Type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || '无法保存。');
  return j as T;
}

export function MeuPerfil({
  aberto,
  fechar,
  tema,
  trocarTema,
  abrirConfiguracoes,
  sair,
  onToast,
}: {
  aberto: boolean;
  fechar: () => void;
  tema: 'light' | 'dark';
  trocarTema: () => void;
  abrirConfiguracoes?: () => void;
  sair: () => void;
  onToast: (m: string) => void;
}) {
  const eu = useEu();
  const animacoes = useAnimacoes();
  const [p, setP] = useState<Perfil | null>(null);
  const [rascunho, setRascunho] = useState({ nome: '', telefone: '', assinatura: '' });
  const [senha, setSenha] = useState({ atual: '', nova: '', confirma: '' });
  const [novoEmail, setNovoEmail] = useState<null | { email: string; senha: string }>(null);
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState<string | null>(null);
  // Aviso no WhatsApp: o mesmo opt-in do sino (rede_avisos_whats), com o telefone do perfil.
  const [whats, setWhats] = useState<{ ativo: boolean; telefone: string; ligadoNaEmpresa: boolean } | null>(null);
  const arquivo = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!aberto) return;
    setErro('');
    chamar<{ perfil: Perfil }>('/api/perfil', 'GET')
      .then(({ perfil }) => {
        setP(perfil);
        setRascunho({ nome: perfil.nome, telefone: perfil.telefone, assinatura: perfil.assinatura });
      })
      .catch((e) => setErro(e.message));
    chamar<{ ativo: boolean; telefone: string; ligadoNaEmpresa: boolean }>('/api/avisos/whatsapp', 'GET')
      .then((w) => setWhats({ ativo: w.ativo, telefone: w.telefone, ligadoNaEmpresa: w.ligadoNaEmpresa }))
      .catch(() => setWhats(null));
  }, [aberto]);

  useEffect(() => {
    if (!aberto) return;
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && fechar();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [aberto, fechar]);

  if (!aberto) return null;

  async function salvarDados(e: React.FormEvent) {
    e.preventDefault();
    setOcupado('dados');
    setErro('');
    try {
      const { perfil } = await chamar<{ perfil: Perfil }>('/api/perfil', 'PATCH', rascunho);
      setP(perfil);
      await carregarEu();
      onToast('个人资料已保存。');
    } catch (err) {
      setErro((err as Error).message);
    } finally {
      setOcupado(null);
    }
  }

  async function mudarWhats(ativo: boolean) {
    if (!p || !whats) return;
    const telefone = (p.telefone || whats.telefone || '').replace(/\D/g, '');
    if (ativo && telefone.length < 10) return setErro('请先在“个人资料”中填写带区号的手机号并保存，再开启。');
    setErro('');
    try {
      const w = await chamar<{ ativo: boolean; telefone: string; ligadoNaEmpresa: boolean }>('/api/avisos/whatsapp', 'PUT', { ativo, telefone });
      setWhats({ ativo: w.ativo, telefone: w.telefone, ligadoNaEmpresa: w.ligadoNaEmpresa });
    } catch (err) {
      setErro((err as Error).message);
    }
  }

  async function trocarFoto(f: File | undefined) {
    if (!f || !p) return;
    setOcupado('foto');
    setErro('');
    try {
      const dataUrl = await prepararFoto(f);
      const { foto } = await chamar<{ foto: string }>('/api/perfil/foto', 'POST', { dataUrl });
      setP({ ...p, foto });
      await Promise.all([carregarEu(), carregarFotos(true)]);
      onToast('头像已更新。');
    } catch (err) {
      setErro((err as Error).message);
    } finally {
      setOcupado(null);
      if (arquivo.current) arquivo.current.value = '';
    }
  }

  async function tirarFoto() {
    if (!p) return;
    setOcupado('foto');
    try {
      await chamar('/api/perfil/foto', 'DELETE');
      setP({ ...p, foto: null });
      await Promise.all([carregarEu(), carregarFotos(true)]);
    } catch (err) {
      setErro((err as Error).message);
    } finally {
      setOcupado(null);
    }
  }

  async function trocarEmail(e: React.FormEvent) {
    e.preventDefault();
    if (!novoEmail || !p) return;
    setOcupado('email');
    setErro('');
    try {
      const r = await chamar<{ perfil: Perfil }>('/api/perfil/email', 'POST', { email: novoEmail.email, senha: novoEmail.senha });
      setP({ ...p, email: r.perfil.email });
      setNovoEmail(null);
      await carregarEu();
      onToast('邮箱已更换。请使用新邮箱登录。');
    } catch (err) {
      setErro((err as Error).message);
    } finally {
      setOcupado(null);
    }
  }

  async function trocarSenha(e: React.FormEvent) {
    e.preventDefault();
    if (senha.nova !== senha.confirma) return setErro('新密码与确认密码不一致。');
    setOcupado('senha');
    setErro('');
    try {
      await chamar('/api/auth/change-password', 'POST', { currentPassword: senha.atual, newPassword: senha.nova });
      setSenha({ atual: '', nova: '', confirma: '' });
      onToast('密码已更改。其他设备已退出账号。');
    } catch (err) {
      setErro((err as Error).message);
    } finally {
      setOcupado(null);
    }
  }

  const alcances = Object.entries(eu.alcance || {}).filter(([m]) => eu.dono || eu.permissoes.modulos[m]?.includes('ver'));
  const mudou = p && (rascunho.nome !== p.nome || rascunho.telefone !== p.telefone || rascunho.assinatura !== p.assinatura);

  return (
    <div className="mp-fundo" onClick={fechar}>
      <aside className="mp" role="dialog" aria-modal="true" aria-label="我的个人资料" onClick={(e) => e.stopPropagation()}>
        <header className="mp-topo">
          <span className="mp-rotulo">我的个人资料</span>
          <button className="mp-fechar" type="button" onClick={fechar} aria-label="关闭">
            <X size={16} />
          </button>
        </header>

        {!p ? (
          <div className="mp-carregando">{erro || '加载中…'}</div>
        ) : (
          <div className="mp-corpo">
            <section className="mp-quem">
              <div className="mp-foto">
                <Avatar nome={p.nome} foto={p.foto} tamanho={88} />
                <button className="mp-foto-btn" type="button" onClick={() => arquivo.current?.click()} disabled={ocupado === 'foto'} aria-label="更换头像" title="更换头像">
                  <Camera size={15} />
                </button>
                <input ref={arquivo} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => trocarFoto(e.target.files?.[0])} />
              </div>
              <div className="mp-quem-txt">
                <strong>{p.nome}</strong>
                <span>{p.email}</span>
                <div className="mp-cargos">
                  {p.cargos.map((c) => (
                    <span key={c.id} className="mp-cargo">
                      <IconeCargo icone={c.icone} cor={c.cor} tamanho={18} />
                      {c.nome}
                    </span>
                  ))}
                  {!p.dono && p.nivel !== null && <span className="mp-nivel" title="层级（1 为最高）">层级 {p.nivel}</span>}
                </div>
                {p.foto && (
                  <button className="mp-link" type="button" onClick={tirarFoto} disabled={ocupado === 'foto'}>
                    <Trash2 size={12} /> 移除头像
                  </button>
                )}
              </div>
            </section>

            {erro && (
              <div className="pg-erro" role="alert">
                <span>{erro}</span>
              </div>
            )}

            <form className="mp-bloco" onSubmit={salvarDados}>
              <h3>个人资料</h3>
              <label className="mp-campo">
                <span>姓名</span>
                <input className="input" value={rascunho.nome} onChange={(e) => setRascunho({ ...rascunho, nome: e.target.value })} />
              </label>
              <label className="mp-campo">
                <span>手机号</span>
                <input className="input" inputMode="tel" placeholder="138 0000 0000" value={rascunho.telefone} onChange={(e) => setRascunho({ ...rascunho, telefone: e.target.value })} />
              </label>
              <label className="mp-campo">
                <span>签名</span>
                <textarea className="input" rows={2} placeholder="例如：张明 · 前台 · 中心门店" value={rascunho.assinatura} onChange={(e) => setRascunho({ ...rascunho, assinatura: e.target.value })} />
                <small>会显示在你选择签名的消息末尾。</small>
              </label>
              <div className="mp-acoes">
                <button className="pg-btn is-primario" type="submit" disabled={!mudou || ocupado === 'dados'}>
                  保存
                </button>
              </div>
            </form>

            <form className="mp-bloco" onSubmit={trocarEmail}>
              <h3>
                <AtSign size={14} /> 登录邮箱
              </h3>
              {!novoEmail ? (
                <div className="mp-linha-email">
                  <span>{p.email}</span>
                  <button className="pg-btn" type="button" onClick={() => setNovoEmail({ email: '', senha: '' })}>
                    更换
                  </button>
                </div>
              ) : (
                <>
                  <label className="mp-campo">
                    <span>新邮箱</span>
                    <input className="input" type="email" autoComplete="email" value={novoEmail.email} onChange={(e) => setNovoEmail({ ...novoEmail, email: e.target.value })} autoFocus />
                  </label>
                  <label className="mp-campo">
                    <span>当前密码（用于确认）</span>
                    <input className="input" type="password" autoComplete="current-password" value={novoEmail.senha} onChange={(e) => setNovoEmail({ ...novoEmail, senha: e.target.value })} />
                  </label>
                  <div className="mp-acoes">
                    <button className="pg-btn" type="button" onClick={() => setNovoEmail(null)}>
                      取消
                    </button>
                    <button className="pg-btn is-primario" type="submit" disabled={!novoEmail.email || !novoEmail.senha || ocupado === 'email'}>
                      更换邮箱
                    </button>
                  </div>
                </>
              )}
            </form>

            <form className="mp-bloco" onSubmit={trocarSenha}>
              <h3>
                <KeyRound size={14} /> 密码
              </h3>
              <input type="text" name="username" autoComplete="username" value={p.email} readOnly hidden />
              <label className="mp-campo">
                <span>当前密码</span>
                <input className="input" type="password" autoComplete="current-password" value={senha.atual} onChange={(e) => setSenha({ ...senha, atual: e.target.value })} />
              </label>
              <div className="mp-duas">
                <label className="mp-campo">
                  <span>新密码</span>
                  <input className="input" type="password" autoComplete="new-password" value={senha.nova} onChange={(e) => setSenha({ ...senha, nova: e.target.value })} />
                </label>
                <label className="mp-campo">
                  <span>再次输入新密码</span>
                  <input className="input" type="password" autoComplete="new-password" value={senha.confirma} onChange={(e) => setSenha({ ...senha, confirma: e.target.value })} />
                </label>
              </div>
              <div className="mp-acoes">
                <button className="pg-btn" type="submit" disabled={!senha.atual || !senha.nova || ocupado === 'senha'}>
                  修改密码
                </button>
              </div>
            </form>

            <section className="mp-bloco">
              <h3>
                <Bell size={14} /> 通知
              </h3>
              <div className="mp-lista">
                <div className="mp-linha">
                  <span>
                    <b>ZapFlow 消息铃</b>
                    <small>始终开启：所有与你相关的内容都会显示在铃铛中。</small>
                  </span>
                  <span className="mp-fixo">已开启</span>
                </div>
                <label className="mp-linha">
                  <span>
                    <b>发送到我的 WhatsApp</b>
                    <small>
                      {whats && !whats.ligadoNaEmpresa
                        ? '企业尚未开启 WhatsApp 通知。'
                        : '紧急事项会发送到你个人资料中的手机号。'}
                    </small>
                  </span>
                  <input type="checkbox" className="mp-chave" disabled={!whats} checked={Boolean(whats?.ativo)} onChange={(e) => mudarWhats(e.target.checked)} />
                </label>
              </div>
            </section>

            <section className="mp-bloco">
              <h3>
                {tema === 'dark' ? <Moon size={14} /> : <Sun size={14} />} 外观
              </h3>
              <div className="mp-tema" role="radiogroup" aria-label="主题">
                <button type="button" role="radio" aria-checked={tema === 'light'} className={tema === 'light' ? 'on' : ''} onClick={() => tema !== 'light' && trocarTema()}>
                  <Sun size={14} /> 浅色
                </button>
                <button type="button" role="radio" aria-checked={tema === 'dark'} className={tema === 'dark' ? 'on' : ''} onClick={() => tema !== 'dark' && trocarTema()}>
                  <Moon size={14} /> 深色
                </button>
              </div>
              <div className="mp-lista">
                <label className="mp-linha">
                  <span>
                    <b>动画</b>
                    <small>
                      {animacoes.sistemaPedeMenos
                        ? '你的电脑要求减少动态效果，因此动画已关闭。'
                        : '用于登录进入以及 CRM 与中心之间切换时。关闭后，所有内容立即显示。'}
                    </small>
                  </span>
                  <input
                    type="checkbox"
                    className="mp-chave"
                    disabled={animacoes.sistemaPedeMenos}
                    checked={animacoes.ligadas}
                    onChange={(e) => definirAnimacoes(e.target.checked)}
                  />
                </label>
              </div>
            </section>

            {!p.dono && (
              <section className="mp-bloco">
                <h3>
                  <Eye size={14} /> 你在这里看到的范围
                </h3>
                <dl className="mp-ve">
                  {alcances.map(([m, a]) => (
                    <div key={m}>
                      <dt>{NOME_MODULO[m] || m}</dt>
                      <dd>{NOME_ALCANCE[a] || a}</dd>
                    </div>
                  ))}
                  <div>
                    <dt>¥ 金额</dt>
                    <dd>{p.verValores ? '可见' : '隐藏'}</dd>
                  </div>
                </dl>
                <small className="mp-nota">由你的职位决定。需要更多权限？请联系门店管理者。</small>
              </section>
            )}
            {(p.dono || (eu.permissoes?.especiais || []).includes('backup_unidade')) && <BackupUnidade />}

            <footer className="mp-pe">
              {p.dono && abrirConfiguracoes && (
                <button className="pg-btn" type="button" onClick={abrirConfiguracoes}>
                  <Settings2 size={14} /> 系统设置
                </button>
              )}
              <button className="pg-btn" type="button" onClick={sair}>
                <LogOut size={14} /> 退出账号
              </button>
            </footer>
          </div>
        )}
      </aside>
    </div>
  );
}
