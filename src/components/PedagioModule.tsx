import React from 'react';
import { ExternalLink } from 'lucide-react';
import { ZapFlowLogo } from './ZapFlowLogo';

// Era o "pedágio" (seguir no X e passar no site). Virou um obrigado, escrito pelo Matheus.
const PARAGRAFOS = [
  '你们都知道我文笔很差！但这段是必须的……嗨，还不认识我的你，哈哈哈，这一切都是为你写的！！是你相信了这个项目，是你在 X 上和我互动，是你向我提出了批评（啊哈哈）和要求。是你像疯子一样提 PR，啊哈哈哈哈（看到我为什么不接受 PR 了吧？😉）。是你在我的网站上请我喝了杯咖啡。是你在读这段话。总之，就是你！！！',
  '兄弟，世界很大，去闯荡吧！ZapFlow 在你的人生里算不了什么，兄弟，你能做成很多事，别让你的未来依附于别人。我不比你强，你也不比我强，你缺的只是勇——气！！！而这个谁也给不了你，兄弟，只有你自己才能解锁它！你需要的东西就在你心里，我的兄弟。做你自己的超级英雄……人生太短暂了……好好想想吧！！！',
  '跟我一起念，诗篇 23：“耶和华是我的牧者，我必不至缺乏！”阿们，阿们！！祝你年末愉快，愿耶稣鼓励你去发现自己的潜力。',
  'ZapFlow？和人生为你准备的东西相比，它算不了什么。来自 Matheusão 的拥抱，亲爱的，愿上帝保佑你！如果你喜欢我或我的项目，就在 X 上关注我或访问我的网站，去那儿看看吧 哈哈哈哈哈',
];

const LINKS = [
  { id: 'x', rotulo: '在 X 上关注我', detalhe: '@mongarde', link: 'https://x.com/mongarde' },
  { id: 'site', rotulo: '访问网站', detalhe: 'deidegraca.com.br', link: 'https://deidegraca.com.br' },
];

export const PedagioModule: React.FC = () => (
  <div className="miolo">
    <section className="obg-palco">
      <article className="obg-carta">
        <div className="obg-topo">
          <span className="obg-logo">
            <ZapFlowLogo size={40} />
          </span>
          <h1 className="obg-titulo">谢谢！！</h1>
        </div>

        <div className="obg-texto">
          {PARAGRAFOS.map((p, i) => (
            <p key={i}>{p}</p>
          ))}
          <p className="obg-assinatura">tmjjj 🫡🫡</p>
        </div>

        <div className="obg-links">
          {LINKS.map((l) => (
            <a key={l.id} href={l.link} target="_blank" rel="noreferrer" className={`btn ${l.id === 'x' ? 'btn-acao' : ''} obg-link`}>
              <span>{l.rotulo}</span>
              <small>{l.detalhe}</small>
              <ExternalLink size={13} />
            </a>
          ))}
        </div>

        <p className="pedagio-terms">
          使用 ZapFlow 即表示你同意{' '}
          <a href="/termos-de-uso.html" target="_blank" rel="noreferrer">
            使用条款
          </a>
          .
        </p>
      </article>
    </section>
  </div>
);
