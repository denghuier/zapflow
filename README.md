<p align="center"><a href="#bugs-e-prs"><img src="https://img.shields.io/badge/%F0%9F%90%9E%20Bugs%20e%20PRs-leia%20antes%20de%20abrir-ef4444?style=for-the-badge" alt="Bug 与 PR：提交前请先阅读"></a></p>

> [!IMPORTANT]
> **我们整理了仓库（2026年12月4日）。** 仓库历史已重新组织。如果你已经下载过 ZapFlow，且 `git pull` 报错，请在文件夹内运行一次：
> ```
> git fetch origin
> git reset --hard origin/main
> ```
> 注意：这会丢弃你对代码所做的修改。之后 `git pull` 会恢复正常。

<div align="center">

<img src="docs/assets/zapflow-icon.svg" width="112" alt="ZapFlow OS" />

# ZapFlow OS

**你的 WhatsApp 变成了 CRM。免费、开源，运行在你的电脑或 VPS 上。**

接待、销售漏斗、Pix、日程和 AI 智能体都集中在一处，无需月费。

[![MIT 许可证](https://img.shields.io/badge/licen%C3%A7a-MIT-22c55e?style=flat-square)](./LICENSE)
[![Node 22.13+](https://img.shields.io/badge/node-22.13%2B-3b82f6?style=flat-square&logo=node.js&logoColor=white)](https://nodejs.org)
[![React 19](https://img.shields.io/badge/react-19-4f46e5?style=flat-square&logo=react&logoColor=white)](https://react.dev)
[![WhatsApp](https://img.shields.io/badge/WhatsApp-QR%20%2B%20API%20oficial-25D366?style=flat-square&logo=whatsapp&logoColor=white)](#whatsapp)
[![开源](https://img.shields.io/badge/open%20source-0800-d8f852?style=flat-square)](#)

<br />

<a href="#instalação-e-execução"><img src="https://img.shields.io/badge/%E2%AC%87%20Como%20instalar-14532d?style=for-the-badge" alt="如何安装" height="44" /></a>
&nbsp;
<a href="https://chat.whatsapp.com/Ls9XNiIPoM0LmLYgsHRfPV"><img src="https://img.shields.io/badge/Grupo%20no%20WhatsApp-25D366?style=for-the-badge&logo=whatsapp&logoColor=white" alt="WhatsApp 群组" height="44" /></a>

<br /><br />

<img src="docs/post-x/zapflow-x.png" alt="ZapFlow OS：你的 WhatsApp 变成了 CRM" width="100%" />

</div>

## 🚧 过路费

ZapFlow 是免费的。这道“过路费”不花一分钱，只需在安装前完成以下事项：

- [ ] [加入 WhatsApp 群组](https://chat.whatsapp.com/Ls9XNiIPoM0LmLYgsHRfPV)
- [ ] [在 X 上关注 @achillessjunior](https://x.com/achillessjunior)
- [ ] [在 X 上关注 @mongarde](https://x.com/mongarde)
- [ ] [在 X 上关注 @joaoedicao](https://x.com/joaoedicao)
- [ ] [在 Mamãe Virei Dev 登记你的项目](https://mamaevireidev.com.br)
- [ ] [给 Clara Finance 点个 Star](https://github.com/cesaroeduardo/clara-finance)
- [ ] [访问 deidegraca.com.br](https://deidegraca.com.br)
- [ ] ⭐ 给 ZapFlow 点个 Star

## 快速安装

**Mac 或 Linux：**

```bash
git clone https://github.com/matheusmongarde/zapflow.git
cd zapflow
./instalar.sh
npm start
```

**Windows（PowerShell）：**

```powershell
git clone https://github.com/matheusmongarde/zapflow.git
cd zapflow
powershell -ExecutionPolicy Bypass -File instalar.ps1
npm start
```

打开 <http://127.0.0.1:4180> 并按引导完成初始设置。

安装程序会首先检查 Node.js：没有就安装，版本过旧就更新。如果出现问题，它会说明原因和解决方法。更喜欢 Docker？请参阅 [Docker 和 Dokploy](#docker-e-dokploy)。

## 更新日志

- **2026年12月8日 · 小修小补。** 这些修复来自一次像真实用户一样的点击测试。对话输入框现在默认打开 **真实 WhatsApp**（之前打开的是“模拟客户”，回复会变成客户说的话）。快速连按两次回车不会重复发送消息。为某个客户输入的文字在切换到其他对话时不会跟过去：每个对话都保存自己的草稿，和 WhatsApp 一样。在两个标签页打开不同门店时，每个标签页各自独立。号码带不带 55、带不带 9，都不会把同一个客户变成两条记录。两位同名客户不会看到彼此的订单。搜索时粘贴带格式的电话号码也能找到客户。
- **2026年12月8日 · 超级大更新：ZapFlow 不再只是一个 CRM。** 现在它覆盖整个运营流程。**我的工作台：** 每个人打开系统看到的都是属于自己的工作（销售、财务、客服、管理者）。**中心** 支持多企业多门店：计分板、队列、团队、日程和实时客户地图。职位与权限范围。接受的提案转为合同，合同转为带阶段、期限和锁定的流程，全部都在客户档案中。规则、字段和自动化可按你的方式自定义，不限定行业。每个门店可配置多个 WhatsApp 号码，各自运行自己的流程（一个掉线，其他继续）。通知铃铛、团队聊天、客户跨门店转移，并且能承载 1 万个客户。创建第一个账号时，有分步引导告诉你点哪里。此外，重复点击二维码不再建立重复连接（由 [@nortjota](https://github.com/nortjota) 发现，[issue #56](https://github.com/matheusmongarde/zapflow/issues/56)）。⚠️ 更新前请备份 `data/` 文件夹；参见 [如何更新](#como-atualizar)。
- **2026年12月4日 · 仓库整理并加固。🚀 明天（12月5日）将发布一次超级大更新！** 今天是清理和安全加固：WhatsApp 收到的带脚本的消息（伪装成照片、文档、音频或 SVG）会被拦截，文件按字节内容校验而不是相信发送者的说法，客户照片在你点击前以模糊形式显示，谎报大小的超大文件会被拒绝，AI 不会把自己的规则转述给索要的人，服务器会拒绝 *node2shell* 攻击（CVE-2026-111497，Node 中 Brotli 的漏洞），面板也加上了禁止内联脚本的 CSP。全部使用 [已测试的安全防护](#segurança-testada) 一节的工具进行了测试。
- **2026年12月2日 · 我又回来了。** ⚠️ **安全修复，请更新：** 使用大写字母编写的 API 路由（`/API/...`）此前无需登录即可响应；安装实例暴露在互联网上的用户应更新并更换 MCP token、`zf_` 密钥以及保存在“连接”中的凭证。对话现在会自动刷新（无需按 F5）。**跟进** 按钮会把消息放入输入框供你发送前复核，其模板位于 **自动回复** 中（配置 AI 密钥后，AI 会基于该模板改写）。Webhook（Evolution、Z-API、UAZAPI）会忽略群组、状态和本号码自己发送的消息，客户也不会再收到“请配置密钥”的内部通知。追踪 SDK 恢复向其他来源的网站投递事件。感谢 [@xCONEx](https://github.com/xCONEx)、[@gabrielfpassos02-debug](https://github.com/gabrielfpassos02-debug) 以及 X 上的朋友们发现的问题；相关修复都在这里重新编写并附带测试。谢谢！
- **2026年12月2日 · 更人性化的接待。** AI 会等客户连续发完消息后再一次性回复整串内容。当你回复时（通过 ZapFlow、使用 Pix 或直接从手机回复），AI 会在该联系人处暂停；**暂停 AI / 交还 AI** 按钮位于对话顶部。自动回复会显示“正在输入...”，且每个联系人一次只发一条。收到的音频（如已在 连接 → 转写 中配置转写）、照片和文档都会进入对话。手机上也能顺畅使用对话，页面按需加载，字体由 ZapFlow 自身提供。感谢 [@WalissonVinicius](https://github.com/WalissonVinicius) 的创意。
- **2026年12月2日 · Bug 与安全审计。** 带 token 的 WhatsApp Webhook（⚠️ 使用网关的用户需要更换 URL，参见 [WhatsApp](#whatsapp)）、仅在 `/api/v1` 生效的集成 token、仅允许自身来源的 CORS、查询功能中的 XSS、使用唯一 txid 并规范化密钥的 Pix、超过余额的付款被阻止、修改数量或重新打开订单时库存准确、按配置时区的“今天”和日程、忽略重复消息、重启后自动重连的二维码、WAHA 正常接收消息、未发出的回复标记为“未发送”，以及 `npm test` 在 GitHub 上运行。问题由 [@WalissonVinicius](https://github.com/WalissonVinicius) 的审计发现。谢谢 Walisson！
- **2026年12月2日 · 在服务器上运行。** 复制按钮（Pix、链接、Google 重定向）现在即使通过 `http://IP:4180` 打开也能正常工作，麦克风会提示缺少 HTTPS 的原因，登录限制不再能被伪造请求头绕过，Docker 镜像也能导入 PDF 报告。参见 [在服务器（VPS）上使用 HTTPS 域名](#num-servidor-vps-use-um-domínio-com-https)。
- **2026年12月2日 · Docker 和 Dokploy。** ZapFlow 现在可以用一条命令在 Docker 中启动，或直接在 Dokploy 中从 GitHub 部署，数据保存在卷中。创意来自 [@Isaaccelso](https://github.com/Isaaccelso)。谢谢 Isaac！
- **2026年12月2日 · 安装程序。** `instalar.sh`（Mac/Linux）和 `instalar.ps1`（Windows）会自动安装或更新 Node.js。此外，当 Node 版本过旧时，`npm install` 现在会给出清晰的提示。

## 关于

面向 WhatsApp 和商业运营的通用 CRM。将接待、销售、商品目录、财务、日程、追踪和运营智能整合到一个本地应用中，可通过 API、AI 服务商和 MCP 工具扩展。

> ZapFlow 面向不同行业的业务。商品、服务、类别、阶段和流程都可以根据每家企业的运营方式进行调整。

## 系统包含的功能

- **CRM 与接待：** 联系人、对话、360° 档案、智能体、提案、文档和可视化流程。
- **查询：** 连接 CRM、知识记忆、关系图谱和公共 API 目录的对话式界面。回答应基于找到的数据；没有证据时，查询会如实说明，而不是编造。
- **销售漏斗与订单：** 可配置的看板、事务性流转、历史记录，并与订单、库存和财务同步。
- **通用商品目录：** 实物商品、服务、数字商品、原材料、组合商品和套装；自由分类、规格、供应商、组成、库存、采购和补货。
- **财务：** 账户、类别、成本中心、应收应付、付款、合同、项目、对账和 AI 用量。指标区分已收现金、营业额和管理结果。
- **日程：** 本地预约以及与 Google Calendar 和 Google Meet 的 OAuth 集成，包括可用时间、冲突、同步和改期。
- **追踪与归因：** 带来源、UTM 和广告标识的链接与事件、联系人触点、报表导入和转化对账。
- **统一指标：** 仪表盘和各模块计数均基于与后端相同的数据源计算，模块间可无刷新更新。
- **自动回复：** 欢迎语、非工作时间、关键词以及作为兜底的 AI。
- **连接与扩展性：** 通过 Baileys（二维码）或 Meta 官方 API 连接 WhatsApp、自带密钥（BYOK）的 AI 服务商、公共 API、语音、MCP 以及在系统中配置的集成。

## WhatsApp

两种连接方式，位于 **设置 → 连接**：

| 方式 | 工作原理 | 适用场景 |
| --- | --- | --- |
| **二维码（Baileys）— 非官方** | 扫描二维码配对普通号码，与 WhatsApp Web 相同。会话保存在 `data/baileys-auth/`。连接断开后会自动重连（包括扫码后 WhatsApp 立即要求的重启）。 | 快速上手，无需 Meta 账号。 |
| **官方 API（Meta Cloud API）** | 通过 `graph.facebook.com/v21.0/{phone-number-id}/messages` 发送。Webhook 位于 `/api/whatsapp/webhook`（校验 `hub.verify_token` + 对原始请求体校验 `X-Hub-Signature-256` 签名）。 | 使用已验证号码的正式运营。 |

> ⚠️ **Baileys 并非官方方式。** 它模拟 WhatsApp Web，未获得 Meta 认可：群发或激进自动化可能导致号码被封。生产环境的 CRM 请使用官方 API；二维码适合测试，或在次要号码上用于小规模使用。

同一个 Webhook 也接受 Evolution、Z-API、UAZAPI 和 WAHA 的 payload。

> 🔐 **Webhook 带有 token。** 没有 Meta 签名时，消息只有携带密钥 token 才能进入（URL 中的 `?token=zwh_...` 或请求头 `X-ZapFlow-Token`）。在 **连接 → WhatsApp** 中复制完整 URL 并登记到你的网关。**如果你已经在使用 Evolution、Z-API、UAZAPI 或 WAHA，请把已登记的 URL 换成新的**，否则消息将无法到达。

### 自动回复

在 **收件箱** 中，点击机器人按钮 🤖 打开自动回复面板。每条收到的消息都会按以下顺序处理：

1. **关键词** — 如果文本包含规则中的某个词（不区分重音或大小写），则回复该规则设置的文本。
2. **非工作时间** — 在配置的营业时间（北京时间）之外收到消息时发出提示，每个联系人每 N 分钟最多一次。
3. **欢迎语** — 新联系人的第一条消息。
4. **AI** — 如果没有任何规则拦截，由 AI 智能体回复（需要 BYOK 密钥）。

AI 会等客户停止发送消息几秒钟（默认：8 秒）后一次性回复全部内容。当有客服人员回复时，规则和 AI 会在该联系人处暂停（默认：12 小时）。这两项都可以在同一面板中调整。你从手机发送的消息只有对已是 CRM 联系人的对话才会进入系统：私人对话不会变成线索。

在文本中使用 `{nome}` 表示客户的名字。回复会在对话中显示 **自动回复** 标签；AI 的回复显示 **AI** 标签。API：`GET/POST /api/settings/auto-reply` 和 `POST /api/settings/auto-reply/test`。

对话沿用 WhatsApp 的视觉风格：绿/白气泡、日期分隔线、`*粗体*`、`_斜体_`、`~删除线~` 和可点击链接，支持浅色和深色主题。

## 运营亮点

### 查询与智能

查询功能整合会话上下文、CRM 360°、文本搜索、已保存的知识、经验学习、关系图谱、运营工具和公共 API。Reasoning Engine 负责规划调查并综合返回的证据。会修改数据的操作在适用时会提交给人工审核。

公共目录收录了 116 个集成。外部服务的可用性会变化；界面可能提示故障、使用限制或服务商不稳定。

### 商品目录与库存

分类由运营方自行创建，不设固定的行业列表。组合配方支持兼容单位换算，并用于计算成本和产能。订单可随流程预留、消耗或退回库存；完成销售本身并不确认收款。销售历史会保存当时的成本和组成项。

### 看板与指标

卡片的移动会连同历史记录一起持久化，并支持重新排序。业务规则将销售漏斗和订单的阶段与相关模块关联起来。统一指标避免把进行中的商机计入已收收入。

### 财务与追踪

财务区分已收、已开票、未结和已付支出。追踪将广告活动事件和来源与联系人的路径及转化关联起来，并提供导入和核对队列。

## 技术栈

- **界面：** React 19、TypeScript、Vite 和 `@xyflow/react`。
- **服务器：** Node.js、Express 5 和 ES 模块。
- **持久化：** 本地 SQLite，由服务器负责表的初始化和演进。
- **集成：** Baileys、Meta WhatsApp Cloud API、Google Calendar API、BYOK 服务商、公共 API 和 MCP JSON-RPC 端点。

## 环境要求

- Node.js 22.13 或更高版本（推荐 LTS 版本）。`instalar.sh` / `instalar.ps1` 会替你处理。
- npm（随 Node 一起提供）。
- 如需使用外部集成，请在 **设置 → 连接** 中配置相应的凭证和账号。

<a id="instalação-e-execução"></a>

## 安装与运行

使用安装程序（检查并更新 Node、安装依赖并构建界面）：

```bash
git clone https://github.com/matheusmongarde/zapflow.git
cd zapflow
./instalar.sh        # Windows：powershell -ExecutionPolicy Bypass -File instalar.ps1
npm start
```

或者，如果你已经安装了 Node 22.13+，也可以手动操作：

```bash
npm ci
npm run build
npm start
```

打开 <http://127.0.0.1:4180>。如果 Node 版本过旧，`npm ci` 会停止并说明如何更新。

<a id="como-atualizar"></a>

### 如何更新

在 ZapFlow 文件夹内，先停止运行：

```bash
cp -r data data-backup   # 首先备份（Windows：Copy-Item data data-backup -Recurse）
git pull
npm ci
npm run build
npm start
```

如果 `git pull` 因 12 月 4 日的仓库整理而报错，请查看本页顶部的提示。

<a id="docker-e-dokploy"></a>

### Docker 和 Dokploy

仓库中有一个 `Dockerfile`（创意来自 [@Isaaccelso](https://github.com/Isaaccelso)）。每次更新时都会在 GitHub 上自动构建并测试镜像。

```bash
docker build -t zapflow .
docker run -d --name zapflow --restart unless-stopped -p 4180:4180 -v zapflow-data:/app/data zapflow
```

打开 <http://127.0.0.1:4180>。停止并重新启动：`docker stop zapflow` 和 `docker start zapflow`。数据保留在卷 `zapflow-data` 中。

**在 Dokploy 中：** 创建一个 **Application** 类型的服务，选择 **GitHub** 作为来源并填写 `https://github.com/matheusmongarde/zapflow`。Dokploy 会自动识别 `Dockerfile`。将容器端口设为 `4180`，通过平台代理绑定一个带 HTTPS 的域名，并添加一个持久卷，目标路径为 **`/app/data`**。

- **`/app/data` 是必需的：** 数据库（`crm.sqlite`）、加密密钥、WhatsApp 会话、配置、上传文件和音频都存放在这里。没有该卷，每次部署都会丢失所有数据。
- **部署后请立即创建账号。** 在管理员账号存在之前，谁先打开 URL 谁就能创建它。
- 容器以非 root 身份运行（用户 `node`，UID 1000）。使用绑定挂载时，请为该 UID 授予写入权限。不要将卷挂载到 `/app` 或 `/app/server`。
- 更新前请备份 `/app/data`。更新时保持同一个卷重新部署即可。

服务器默认使用 `HOST=0.0.0.0` 和端口 `4180`。如需修改：

```bash
HOST=0.0.0.0 PORT=4180 npm start
```

<a id="num-servidor-vps-use-um-domínio-com-https"></a>

### 在服务器（VPS）上使用 HTTPS 域名

通过 `http://服务器IP:4180` 打开 ZapFlow 可以快速查看，但浏览器在非 HTTPS 下会限制某些功能：

| 功能 | 通过 `http://IP:4180` | 通过 `https://your-domain` |
| --- | --- | --- |
| 通过麦克风录制音频 | ❌ 浏览器不允许使用麦克风 | ✅ |
| Google 日历和 Meet | ❌ Google 只接受 HTTPS 重定向（或 `127.0.0.1`） | ✅ 登记 `https://your-domain/api/integrations/google-calendar/callback` |
| Meta 官方 API 的 Webhook | ❌ Meta 要求 HTTPS | ✅ `https://your-domain/api/whatsapp/webhook` |
| 外部网站上的追踪 | ❌ | ✅ |
| 通过二维码连接 WhatsApp、CRM、AI、Pix | ✅ | ✅ |

在前面放一个 HTTPS 代理：Dokploy 或 Coolify 自带的代理、Caddy（`your-domain { reverse_proxy 127.0.0.1:4180 }`）或使用 Let's Encrypt 的 Nginx。当代理位于同一台机器或私有网络（Docker、Dokploy）时，ZapFlow 会读取代理传来的 `X-Forwarded-Proto` 和 `X-Forwarded-For`。如果你的代理在其他地址，请在 `TRUST_PROXY` 中指定（IP、网段或跳数）。

### 开发

在一个终端中启动后端：

```bash
npm start
```

在另一个终端中启动 Vite：

```bash
npm run dev
```

Vite 默认开发地址为 <http://127.0.0.1:5175>；`/api` 和 `/mcp` 请求会转发到 `4180` 端口的后端。

## 首次访问

首次打开时，ZapFlow 会显示引导流程（onboarding），创建账号也包含在其中：

1. **管理员账号**：姓名、邮箱和强密码。之后公开注册将被关闭。
2. **企业资料**：你们做什么、服务对象、语气风格和禁用词。WhatsApp 智能体会遵循这份资料。
3. **连接**：向导会自动打开 WhatsApp（二维码）、AI（BYOK）和 Pix。可以跳过，之后在 **连接 → Onboarding** 中返回。

各服务商的默认模型：Claude `claude-sonnet-5-5`，OpenAI `gpt-5-mini`，Gemini `gemini-flash-latest`，Grok `grok-4.3`，DeepSeek `deepseek-chat`。如果旧配置使用了服务商已下线的模型（Claude 3.x、Gemini 1.x/2.0、Grok 2/3），ZapFlow 会自动切换为默认模型。

### 忘记密码？

在运行 ZapFlow 的电脑或服务器上，进入项目文件夹：

```bash
npm run redefinir-senha
```

它会列出账号、要求输入新密码（屏幕上不显示），并结束所有已开启的会话。Docker 中：`docker exec -it <container> npm run redefinir-senha`。

## 集成配置

连接在 ZapFlow 内部的 **设置 → 连接** 中配置。AI、WhatsApp、语音和其他服务的密钥都是可选的，取决于你想使用哪些功能。

Google Calendar 和 Meet：

1. 在 Google Cloud 中启用 Google Calendar API，并创建 Web application 类型的 OAuth Client。
2. 登记连接面板中给出的 Redirect URI。默认本地访问地址为：`http://127.0.0.1:4180/api/integrations/google-calendar/callback`。
3. 在 ZapFlow 中填写 Client ID 和 Client Secret，并授权 Google 账号。
4. 如果 OAuth 应用在 Google Cloud 中处于 **Testing** 模式，请将你的邮箱加入 *Test users*。在此模式下，Google 每 7 天会让登录过期；请将应用发布（**In production**），以免连接断开。

WhatsApp 需要与本地会话配对。项目不提供 OAuth 及外部服务商的凭证。

## 可用命令

| 命令 | 用途 |
| --- | --- |
| `npm run dev` | 启动 Vite 开发界面。 |
| `npm run build` | 在 `dist/` 中生成生产界面。 |
| `npm run typecheck` | 检查 TypeScript 类型而不输出文件。 |
| `npm start` | 启动 Express 服务器并提供应用服务。 |
| `npm test` | 运行所有 `scripts/test-*.mjs`，每个测试相互隔离并使用内存数据库。 |

回归测试是 `scripts/` 中的独立脚本。只运行其中一个：

```bash
NODE_ENV=test ZAPFLOW_TEST_MEMORY=1 node scripts/test-finance-3.0.mjs
```

## 项目结构

```text
server/                 API、SQLite、业务规则和集成
server/baileys.mjs      通过二维码连接 WhatsApp
server/inbound.mjs      消息入口 + 自动回复
server/whatsapp-dispatcher.mjs  Meta 官方 API 和 Webhook
server/intel/           查询、搜索、记忆、图谱和工具
src/                    React 应用和可视化模块
scripts/                审计、语料生成和隔离测试
data/                   本地数据库、配置和生成的文件
dist/                   界面的生产构建
```

## 数据与安全

安装或使用 ZapFlow 即表示你同意 [使用条款](./TERMOS-DE-USO.md)。应用内位于 `/termos-de-uso.html`。

- 主数据库是 `data/crm.sqlite`；`data/` 文件夹还可能包含媒体文件、审计记录和本地加密密钥。
- 在更新或迁移已有重要数据的安装实例之前，请备份 `data/` 文件夹。
- **不要将 `data/`、SQLite 数据库、密钥文件、token、凭证或 WhatsApp 会话发布或包含在提交、打包或截图中。** 本地密钥必须与受保护的安装实例放在一起；丢失它可能导致此前加密的机密无法读取。
- 仅使用安装负责人授权账号的凭证配置集成。
- MCP 端点使用由 ZapFlow 管理的 token。请像对待密码一样对待它，不要公开分享。
- 本项目不包含 Google、AI 服务商、广告平台或 WhatsApp 账号的凭证。

<a id="segurança-testada"></a>

### 已测试的安全防护

每次更新前，ZapFlow 都会针对本地安装实例运行开源安全与渗透测试工具。最近一次测试：**2026年12月4日**。

| 工具 | 测试内容 | 结果 |
|---|---|---|
| [gitleaks](https://github.com/gitleaks/gitleaks) | 代码和整个 git 历史中的密码、密钥和 token | ✅ 未发现真实机密 |
| [npm audit](https://docs.npmjs.com/cli/commands/npm-audit) | 存在已知漏洞的依赖 | ✅ 0 个漏洞 |
| [Trivy](https://github.com/aquasecurity/trivy) | 依赖、Dockerfile 和机密 | ✅ 0 个漏洞，Dockerfile 干净 |
| [Semgrep](https://github.com/semgrep/semgrep) | 危险代码片段（注入、XSS、加密、重定向） | ✅ 无严重问题；警告已逐条审查 |
| [sqlmap](https://github.com/sqlmapproject/sqlmap) | 搜索和登录中的 SQL 注入 | ✅ 无注入 |
| [Nuclei](https://github.com/projectdiscovery/nuclei) | 已知漏洞和服务器错误配置 | ✅ 发现了 *node2shell*（CVE-2026-111497，Node 内 Brotli 漏洞）：ZapFlow 现在会拒绝 Brotli 请求体。只剩信息类条目 |
| [OWASP ZAP](https://github.com/zaproxy/zaproxy) | 自动化 Web 攻击：浏览系统并尝试入侵 | ✅ 无漏洞。CSP 禁止内联脚本；保留了 2 个有意接受的警告：内联样式（用于 A4 打印）和来自任意 https 网站的商品目录图片 |
| 自研测试（[`test-seguranca-midia-recebida`](scripts/test-seguranca-midia-recebida.mjs)） | **通过 WhatsApp 消息**发起的攻击：带脚本的照片、文档和音频，SVG，谎报大小的超大文件，恶意文件名，隐藏给 AI 的命令 | ✅ 全部被拦截：文件类型按字节校验，不匹配的只下载，媒体在沙箱中打开，客户照片在点击前以模糊形式显示，AI 不会转述自己的规则 |

发现漏洞？请提交 [issue](../../issues) 描述问题（不要发布任何人的数据），我们会修复。

#### 要在 VPS 上部署 ZapFlow？保护好你的 CRM！🛡️

上述测试保障的是**代码**。**你的服务器**由你负责：每台 VPS 的防火墙、域名、代理和密码都不同。因此，在放入真实客户之前，请做好自己的部分：

1. **保持 Node.js 更新**（官方 Docker 已使用 `node:24` 镜像；请定期更新镜像）。
1. **使用带域名的 HTTPS**（参见 [在服务器（VPS）上使用 HTTPS 域名](#num-servidor-vps-use-um-domínio-com-https)）并为管理员设置强密码。
2. **关闭**不需要开放的端口。只保留 443（以及 SSH 端口，最好使用密钥）。如果不想开放任何端口，可以用 [cloudflared](https://github.com/cloudflare/cloudflared) 通过隧道发布 ZapFlow。
3. **使用下表中的相同工具，对**你的**安装实例运行你自己的漏洞测试：**

```bash
# 你的代码/文件夹中的机密
gitleaks dir .
# 依赖和 Dockerfile
trivy fs --scanners vuln,misconfig,secret .
# 已知漏洞和服务器配置
nuclei -u https://seu-dominio.com.br -as
# 自动化 Web 攻击
zap.sh -cmd -quickurl https://seu-dominio.com.br -quickout relatorio.json
```

> ⚠️ **只在**你自己的服务器上**运行这些工具。未经授权测试他人的系统属于违法行为（Lei 12.737/2012）。**

**你服务器的扫描器结果不是 ZapFlow 的 bug。** 代理缺少请求头、VPS 上开放了端口或证书过期，都应在你的配置中解决：按你的方式调整。漏洞 issue 仅用于**代码中**的缺陷，并请附上在全新安装中复现的步骤。


## 相关文档

- [使用条款](./TERMOS-DE-USO.md)

## 项目

ZapFlow OS 由 [Matheus Mongarde](https://github.com/matheusmongarde) 开发。

### 贡献者

- [@Isaaccelso](https://github.com/Isaaccelso)：Docker 和 Dokploy 的创意。
- [@WalissonVinicius](https://github.com/WalissonVinicius)：Bug 与安全审计，以及更人性化接待的创意（AI 等待客户、客服回复时暂停、对话中的媒体）（问题报告）。
- [@euchicosousa](https://github.com/euchicosousa)：发现 OpenAI 新模型（如 GPT-6）中的 `max_tokens` 错误（[issue #46](https://github.com/matheusmongarde/zapflow/issues/46)，2026年12月3日）。
- [@Verifiedlabs](https://github.com/Verifiedlabs)：安全研究并负责任地报告了内部地址过滤问题（[issue #47](https://github.com/matheusmongarde/zapflow/issues/47)，2026年12月3日）。
- [@nortjota](https://github.com/nortjota)：发现多次点击“生成二维码”时产生重复连接，以及首次访问时二维码只有按 F5 才出现的问题（[issue #56](https://github.com/matheusmongarde/zapflow/issues/56)，2026年12月8日）。

### 献词

本项目献给 **Achilles**（[@achillessjunior](https://x.com/achillessjunior)），他相信 ZapFlow，并支持它走完从构想到落地的最后一段路。谢谢你，兄弟。

### 社区

加入 [WhatsApp 群组](https://chat.whatsapp.com/Ls9XNiIPoM0LmLYgsHRfPV) 交流自动化、提问，并第一时间获取新动态。

<a id="bugs-e-prs"></a>

## Bug 与 PR

**这个项目属于你们。** 全部代码都在这里，免费提供。下载、修改、为你的客户调整、销售、在它之上建立你自己的公司并赚钱。真的，请随意：它开源就是为了这个。

**我们不接受 Pull Requests。** 🙏 这不是谦虚：PR 超出项目范围，会干扰本地开发。想要不同的功能？请 fork 一份并按你的方式修改。本仓库已关闭 Pull Requests。

**发现 bug 或问题？** 请提交 [issue](../../issues)，说明发生了什么以及如何复现。我们非常乐意修复。💚

**我们不会把商业公司放进项目里。** 所有功能对所有人免费、0800。第三方集成、赞助或付费服务都不接受，无论通过 PR 还是 issue。

**自动提交 PR 和 issue 的机器人：** 省省你们的 token 吧。会被直接关闭，不予阅读。😄
