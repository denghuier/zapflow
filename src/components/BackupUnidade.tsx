// Backup e restauração da unidade inteira (fica no Meu perfil de quem pode: dono e gestor).
import React, { useEffect, useRef, useState } from 'react';
import { DatabaseBackup, Download, RotateCcw, Upload } from 'lucide-react';

type Estado = { unidade: { id: string; nome: string } | null; copias: string[] };
type Resultado = { tabelas: number; linhas: number; feitoEm: string; copiaAntes: string };

const quando = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('zh-CN', { dateStyle: 'short', timeStyle: 'short' });
};
const tamanho = (b: number) => (b > 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1).replace('.', ',')} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

export function BackupUnidade() {
  const [estado, setEstado] = useState<Estado | null>(null);
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [senha, setSenha] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');
  const [feito, setFeito] = useState<Resultado | null>(null);
  const [desfeito, setDesfeito] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    fetch('/api/backup-unidade', { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => j && setEstado({ unidade: j.unidade, copias: j.copias || [] }))
      .catch(() => {});
  }, []);
  if (!estado) return null;
  const nome = estado.unidade?.nome || '本门店';

  const restaurar = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!arquivo || !senha) return;
    setOcupado(true);
    setErro('');
    try {
      const r = await fetch('/api/backup-unidade/restaurar', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/octet-stream', 'X-Senha': encodeURIComponent(senha) },
        body: arquivo,
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || '恢复失败。');
      setFeito(j);
      setArquivo(null);
      if (input.current) input.current.value = '';
    } catch (e) {
      setErro(e instanceof Error ? e.message : '恢复失败。');
    } finally {
      setOcupado(false);
    }
  };
  const desfazer = async () => {
    if (!feito || !senha) return;
    setOcupado(true);
    setErro('');
    try {
      const r = await fetch('/api/backup-unidade/desfazer', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ senha, copia: feito.copiaAntes }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || '撤销失败。');
      setDesfeito(true);
    } catch (e) {
      setErro(e instanceof Error ? e.message : '撤销失败。');
    } finally {
      setOcupado(false);
    }
  };

  return (
    <section className="mp-bloco mp-backup">
      <h3>
        <DatabaseBackup size={14} /> 门店备份
      </h3>
      <p className="mp-nota">
        一个包含 <b>{nome}</b> 全部数据的文件：客户、对话、销售漏斗、提案、合同、流程、财务、日程和设置。API 密钥和密码不会写入文件；照片和音频也不会。
      </p>
      <div className="mp-acoes mp-acoes-esq">
        <a className="pg-btn" href="/api/backup-unidade/arquivo" download>
          <Download size={14} /> 立即下载备份
        </a>
        <button className="pg-btn is-quieto" type="button" onClick={() => input.current?.click()} disabled={ocupado}>
          <Upload size={14} /> 从文件恢复
        </button>
        <input
          ref={input}
          type="file"
          accept=".zapflow-backup,application/gzip"
          hidden
          onChange={(e) => {
            setArquivo(e.target.files?.[0] || null);
            setFeito(null);
            setDesfeito(false);
            setErro('');
          }}
        />
      </div>

      {arquivo && (
        <form className="mp-backup-confirma" onSubmit={restaurar}>
          <p>
            <b>此操作会用文件 <i>{arquivo.name}</i>（{tamanho(arquivo.size)}）中的数据替换 {nome} 的全部数据</b>。备份之后新增的内容会丢失。替换前，我会保存一份当前副本，以便你回退。
          </p>
          <label className="mp-campo">
            <span>请输入密码确认</span>
            <input className="input" type="password" autoComplete="current-password" value={senha} onChange={(e) => setSenha(e.target.value)} />
          </label>
          <div className="mp-acoes mp-acoes-esq">
            <button className="pg-btn is-perigo" type="submit" disabled={!senha || ocupado}>
              {ocupado ? '恢复中…' : '恢复门店数据'}
            </button>
            <button className="pg-btn is-quieto" type="button" onClick={() => (setArquivo(null), input.current && (input.current.value = ''))}>
              取消
            </button>
          </div>
        </form>
      )}

      {feito && (
        <div className="mp-backup-feito" role="status">
          <p>
            {desfeito ? (
              <>已恢复到恢复前的状态。</>
            ) : (
              <>
                已恢复：{feito.linhas.toLocaleString('zh-CN')} 条记录，共 {feito.tabelas} 张表，来自 {quando(feito.feitoEm)} 的备份。
              </>
            )}
          </p>
          <div className="mp-acoes mp-acoes-esq">
            <button className="pg-btn" type="button" onClick={() => window.location.reload()}>
              重新加载页面
            </button>
            {!desfeito && (
              <button className="pg-btn is-quieto" type="button" onClick={desfazer} disabled={ocupado || !senha}>
                <RotateCcw size={14} /> 撤销恢复
              </button>
            )}
          </div>
        </div>
      )}
      {erro && (
        <p className="proposal-error" role="alert">
          {erro}
        </p>
      )}
    </section>
  );
}
