# hoshi-gateway

Hoshi Harness 的企业网关。管理员在这里维护用户、模型供应商、分配给用户的供应商密钥、插件元数据，以及带版本的 Skill 市场。客户端用用户名和密码登录后，网关下发该用户可用的供应商、密钥和模型列表。

网关不代理模型请求，也不下载插件包。客户端拿到 `baseUrl` 和 `apiKey` 后，直接请求对应的模型供应商。Skill 市场只托管管理员发布的文本文件 bundle，由 Hoshi Desktop Host 显式安装到 Harness 用户级 Skill 目录。

客户端字段说明见 [docs/client-integration.md](docs/client-integration.md)。

## 环境

- Node.js 22.5 或更高，需要内置的 `node:sqlite`。建议使用 Node 24。
- 只使用 Node.js 自带模块，不需要安装依赖。
- 启动时 Node 可能打印 SQLite 的实验特性警告，不影响这里用到的接口。

## 启动

```powershell
cd D:\code\dsh_study\hoshi-gateway
node src/server.js
```

也可以：

```bash
npm start
npm run dev
```

`npm run dev` 使用 `node --watch`，源码变化后会重启进程。

默认监听 `http://127.0.0.1:8787`。根路径 `/` 会跳转到管理后台 `/admin`。

第一次启动时，如果 `config/gateway.json` 不存在，网关会创建它，并生成初始管理员密码。打开该文件，读取 `bootstrapAdmin.username` 和 `bootstrapAdmin.password`。这个管理员只在用户表为空时写入数据库。之后改密码请走管理后台或管理接口，改配置文件不会更新已经创建的账号。

## 配置

默认配置文件是 `config/gateway.json`，可用环境变量 `HOSHI_GATEWAY_CONFIG` 改路径。仓库里只提交模板 `config/gateway.example.json`。`config/gateway.json`、`data/` 和日志已被 Git 忽略，不要把管理员密码、数据库或 `data/secret.key` 提交上去。

```json
{
  "server": {
    "host": "127.0.0.1",
    "port": 8787
  },
  "storage": {
    "dataDir": "./data",
    "databaseFile": "gateway.sqlite",
    "secretFile": "secret.key"
  },
  "bootstrapAdmin": {
    "username": "admin",
    "password": "replace-with-a-strong-password"
  },
  "security": {
    "tokenTtlSeconds": 604800,
    "secret": ""
  }
}
```

| 字段 | 作用 |
|---|---|
| `server.host` / `server.port` | 监听地址和端口 |
| `storage.dataDir` | 数据目录。相对路径从进程当前工作目录解析 |
| `storage.databaseFile` | SQLite 文件名，默认 `gateway.sqlite` |
| `storage.secretFile` | 未设置 `security.secret` 时使用的加密密钥文件 |
| `bootstrapAdmin` | 用户表为空时创建的初始管理员 |
| `security.tokenTtlSeconds` | 登录 token 有效期，默认 604800 秒，即 7 天 |
| `security.secret` | AES-GCM 密钥来源。留空则生成并复用 `secretFile` |

优先级是环境变量 > 配置文件 > 内置默认值。

| 环境变量 | 对应配置 |
|---|---|
| `PORT` | `server.port` |
| `HOSHI_GATEWAY_HOST` | `server.host` |
| `HOSHI_GATEWAY_DATA_DIR` | `storage.dataDir` |
| `HOSHI_GATEWAY_ADMIN_USERNAME` | `bootstrapAdmin.username` |
| `HOSHI_GATEWAY_ADMIN_PASSWORD` | `bootstrapAdmin.password` |
| `HOSHI_GATEWAY_SECRET` | `security.secret` |
| `HOSHI_GATEWAY_TOKEN_TTL_SECONDS` | `security.tokenTtlSeconds` |
| `HOSHI_GATEWAY_CONFIG` | 配置文件路径 |

`security.secret` 和 `data/secret.key` 必须保持稳定。更换后，数据库里已加密的供应商密钥无法解密。

## 管理后台怎么配

打开 `http://127.0.0.1:8787/admin`，用管理员账号登录。

建议顺序：

1. 在「用户」里创建客户端用户。角色只能是 `admin` 或 `user`。
2. 在「供应商」里创建模型供应商，填写名称、类型、`baseUrl`，并维护模型列表。模型列表每行一个模型 ID。
3. 在「密钥」里把某个供应商的 API key 分配给指定用户。一个用户可以在同一供应商下有多把密钥。
4. 如需下发插件目录，在「插件」里登记插件元数据。
5. 在「技能市场」创建技能并发布版本；标记为「内置」的技能会在 Hoshi Desktop 登录 Gateway 时自动安装和更新，其他技能由用户在 Desktop 中选择安装。

客户端登录只会拿到同时满足这些条件的供应商：

- 供应商已启用；
- 该用户在这个供应商下至少有一把已启用的密钥。

下发的 `models` 是管理员写在供应商上的模型 ID 列表。网关不会用供应商地址和密钥去查询模型。列表为空时，响应里的 `models` 是 `[]`。

供应商类型只能是：

| 值 | 含义 |
|---|---|
| `deepseek` | DeepSeek 接口 |
| `openai-compatible` | OpenAI 兼容接口 |
| `anthropic` | Anthropic 接口 |
| `custom` | 自定义接口 |

后台页面由 `views/` 中的 HTML 模板渲染，样式在 `public/admin.css`。会改数据的表单带 CSRF 校验。后台登录使用 HttpOnly Cookie `hoshi_admin`，和管理 API 的 bearer token 不是同一种凭证。

## 客户端接口

| 方法 | 路径 | 说明 |
|---|---|---|
| POST | `/api/v0/client/login` | 用户名和密码登录，返回 token、用户、供应商、密钥和插件 |
| GET | `/api/v0/client/me` | 用 bearer token 查看当前用户和 token 过期时间，不返回供应商 |
| GET | `/api/v0/client/contract` | 返回 `{ "product": "hoshi-gateway", "authProtocol": "/api/v0/client" }` |
| GET | `/api/v0/client/skills` | 登录后获取已启用的市场 Skill 元数据，不含正文 |
| GET | `/api/v0/client/skills/:slug` | 登录后获取当前版本元数据和 `files` bundle |
| POST | `/api/v0/client/logout` | 立即撤销当前 token |
| GET | `/healthz` | 返回 `{ "ok": true }` |

登录请求：

```json
{ "username": "alice", "password": "secret" }
```

登录成功后，响应包含 `providers[].models` 和 `providers[].keys[].apiKey`。完整密钥只在登录响应中出现，不要写入日志。

技能目录不放在登录响应中。Desktop 登录后会单独读取市场目录并按策略同步内置技能和已安装技能。

技能包的 `SKILL.md` 放在 bundle 根目录；可附加 `references/` 等相对路径文本文件。每个版本不可覆盖，发布新版本必须使用更高的语义版本号。Gateway 和 Host 会拒绝路径穿越、Windows 保留文件名、同名大小写冲突及超过 50 MiB 的 bundle。管理员页面可编辑 `SKILL.md` 和 JSON 附加文本文件；API 同样接受 `files` 对象。

市场暂时不可用或同步发生冲突时，Desktop 登录仍会成功；本地已有技能保持可用，技能页面会显示市场或同步错误。

`GET /api/v0/client/me` 需要：

```http
Authorization: Bearer <token>
```

它返回 `user` 和 `expiresAt`。token 无效、过期或已撤销时返回 `401 unauthorized`。

## 管理 API

`/api/v1/admin/*` 需要管理员的 bearer token。普通用户返回 `403 forbidden`。

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/v1/admin/users` | 用户列表，不含密码哈希 |
| POST | `/api/v1/admin/users` | 创建用户 |
| GET | `/api/v1/admin/users/:id` | 获取用户 |
| PATCH | `/api/v1/admin/users/:id` | 更新显示名、密码、角色或启用状态 |
| POST | `/api/v1/admin/users/:id/deactivate` | 停用用户并撤销其全部 token |
| GET | `/api/v1/admin/providers` | 供应商列表 |
| POST | `/api/v1/admin/providers` | 创建供应商，可传 `models` |
| GET | `/api/v1/admin/providers/:id` | 获取供应商 |
| PATCH | `/api/v1/admin/providers/:id` | 更新供应商，传入 `models` 会整体替换模型列表 |
| DELETE | `/api/v1/admin/providers/:id` | 删除供应商及其密钥分配 |
| GET | `/api/v1/admin/keys` | 密钥分配列表，可用 `userId`、`providerId` 过滤 |
| POST | `/api/v1/admin/keys` | 给用户分配供应商密钥 |
| GET | `/api/v1/admin/keys/:id` | 获取密钥分配，密钥以掩码返回 |
| PATCH | `/api/v1/admin/keys/:id` | 更新密钥分配 |
| DELETE | `/api/v1/admin/keys/:id` | 删除密钥分配 |
| GET | `/api/v1/admin/plugins` | 插件列表 |
| POST | `/api/v1/admin/plugins` | 创建插件 |
| GET | `/api/v1/admin/plugins/:id` | 获取插件 |
| PATCH | `/api/v1/admin/plugins/:id` | 更新插件 |
| DELETE | `/api/v1/admin/plugins/:id` | 删除插件 |
| GET | `/api/v1/admin/skills` | 查看全部市场技能，包括停用项 |
| POST | `/api/v1/admin/skills` | 创建技能并发布首个版本 |
| GET | `/api/v1/admin/skills/:slug` | 查看技能元数据和当前版本文件 |
| PATCH | `/api/v1/admin/skills/:slug` | 修改元数据，或同时发布更高版本 |
| DELETE | `/api/v1/admin/skills/:slug` | 删除技能及其版本历史 |

创建技能的请求示例：

```json
{
  "slug": "meeting-notes",
  "name": "Meeting notes",
  "description": "Turn transcripts into concise notes.",
  "category": "productivity",
  "builtin": false,
  "enabled": true,
  "version": "1.0.0",
  "files": {
    "SKILL.md": "---\nname: meeting-notes\ndescription: Turn transcripts into concise notes.\n---\n\nSummarize decisions and actions.",
    "references/format.md": "Formatting guidance."
  }
}
```

更新时通过 `PATCH /api/v1/admin/skills/:slug` 传入更高的 `version` 和完整的新 `files`。同一个版本不可覆盖。用户级第三方 Skill 仍由 Harness 原生文件系统提供方发现，不会自动上传到 Gateway；工作区级 Skill 不纳入 Hoshi 管理页。

管理页面创建技能时填写元数据并上传 ZIP。压缩包可直接包含 `SKILL.md`，也可包含一个顶层技能目录；Gateway 会校验并解包后发布版本。压缩包和解压后的文件总量上限均为 50 MiB，最多 256 个文件，必须包含根目录 `SKILL.md`。

`models` 是字符串数组。每一项会去掉首尾空白，重复项保留第一次出现的顺序。不是数组，或其中有空字符串、非字符串时，返回 `400 invalid_request`。创建时省略 `models` 会保存 `[]`。更新时省略 `models` 会保留原列表，传入 `[]` 会清空。

插件的 `githubUrl` 如果填写，必须是 `https://github.com/owner/repo`。

## 目录

```text
config/
  gateway.example.json   配置模板
  gateway.json           本地配置，含管理员密码，不提交
docs/
  client-integration.md  客户端接入说明
views/                   管理后台 HTML 模板
public/admin.css         管理后台样式
src/
  config.js              读取全局配置
  server.js              进程入口
  router.js              路由分发
  crypto.js              密码哈希、token、AES-GCM
  secret.js              加密密钥来源
  presenters.js          对外字段
  validation.js          请求校验
  application/           给 HTTP 层使用的用例
  domain/provider-types.js
  domain/market-skills.js
  db/                    SQLite 连接和迁移
  repositories/          用户、供应商、密钥、插件、技能、token
  services/              业务逻辑
  routes/                认证、客户端、管理 API、管理后台
  ui/                    后台页面的视图模型
tests/smoke.mjs          端到端冒烟测试
data/                    运行后生成的数据库和密钥文件，不提交
```

## 测试

```bash
npm test
```

冒烟测试会启动临时网关，覆盖管理接口、后台页面、登录下发、技能版本发布、bundle 校验和 v5 数据库升级。

## 安全

- 生产环境通过 HTTPS 暴露网关。
- 不要提交 `config/gateway.json`、`data/gateway.sqlite` 和 `data/secret.key`。
- 登录响应包含完整的模型 API key。
- 数据库中的供应商密钥使用 AES-GCM 加密。
- 没有 refresh token。token 到期、用户被停用或主动退出后，需要重新登录。