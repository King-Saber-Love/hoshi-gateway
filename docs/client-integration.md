# hoshi-gateway 客户端接入文档

本文说明 Hoshi Harness 客户端如何接入 `hoshi-gateway`：登录、保存 token、使用下发的供应商、密钥和模型列表，以及退出和失效处理。

客户端接口版本是 `/api/v0`。升级网关后，应核对客户端是否仍按本文的字段解析响应。

## 1. 客户端需要的配置

客户端只需要知道网关基础地址。当前没有自动发现，需要在企业构建或配置里显式提供，例如 `HOSHI_GATEWAY_URL`。

本地默认地址：

```text
http://127.0.0.1:8787
```

生产环境应通过 HTTPS 访问网关。

## 2. 管理员需要先准备的数据

客户端登录前，管理员需要在网关中完成这些配置：

1. 创建用户。
2. 创建供应商，并填写该供应商的模型列表。模型列表由管理员维护，每项是一个模型 ID。
3. 把该供应商的 API key 分配给这个用户。

登录响应只包含已启用、并且该用户至少有一把已启用密钥的供应商。`models` 原样下发管理员维护的列表；没有配置时是 `[]`。网关不会请求供应商的模型接口。

## 3. 登录

```http
POST /api/v0/client/login
Content-Type: application/json
```

```json
{
  "username": "alice",
  "password": "secret"
}
```

成功时返回 `200`，响应见第 5 节。用户名或密码错误，或账号已停用时，返回 `401`：

```json
{
  "error": "invalid_credentials",
  "message": "Username or password is incorrect"
}
```

登录成功后：

1. 确认 `tokenType` 为 `Bearer`，并检查 `expiresAt`。
2. 把 `token` 存进客户端凭据存储，不要写入日志、遥测或普通配置文件。
3. 用 `providers` 建立模型配置。
4. 用 `plugins` 建立插件目录。当前网关只下发插件元数据，不提供插件包下载。

## 4. 登录之后的接口

### 4.1 查看当前身份

```http
GET /api/v0/client/me
Authorization: Bearer <token>
```

成功响应：

```json
{
  "user": {
    "id": "usr_...",
    "username": "alice",
    "displayName": "Alice",
    "role": "user",
    "active": true,
    "createdAt": 1760000000000,
    "updatedAt": 1760000000000
  },
  "expiresAt": 1760000000000
}
```

这个接口不返回供应商、密钥或模型列表。管理员在登录之后修改了模型列表，客户端要重新登录才能拿到新列表。

### 4.2 查看协议标识

```http
GET /api/v0/client/contract
```

不需要登录。成功响应：

```json
{
  "product": "hoshi-gateway",
  "authProtocol": "/api/v0/client"
}
```

### 4.3 退出

```http
POST /api/v0/client/logout
Authorization: Bearer <token>
```

成功响应：

```json
{ "ok": true }
```

退出后该 token 立即失效。无论这次请求是否成功，客户端都应清除本地 token。管理员停用用户时，该用户的全部 token 也会失效。

### 4.4 token 规则

- 默认有效期是 604800 秒，即 7 天，可由 `security.tokenTtlSeconds` 调整。
- `expiresAt` 是 Unix 毫秒时间戳。
- token 明文只在登录响应中返回一次。数据库只保存它的 SHA-256 摘要。
- 没有 refresh token，也没有 OIDC 或 SAML。到期后需要重新提交用户名和密码。

### 4.5 Gateway Skill 市场

Hoshi Desktop 登录后使用同一 bearer token 调用市场接口；登录响应本身不携带 Skill bundle。

```http
GET /api/v0/client/skills
Authorization: Bearer <token>
```

目录只返回已启用技能的元数据，包括 `slug`、`version`、`builtin` 和 `checksum`，不含正文。安装或更新时读取当前 bundle：

```http
GET /api/v0/client/skills/meeting-notes
Authorization: Bearer <token>
```

响应中的 `skill.files` 是从相对文件路径到内容的对象，必须包含根目录 UTF-8 文本 `SKILL.md`。UTF-8 文件以字符串返回；二进制文件使用 `{ "encoding": "base64", "content": "..." }`。Bundle 最大 50 MiB、最多 256 个文件；路径必须是安全的相对路径。同一版本内容不可变，发布更新必须递增语义版本号。

Desktop 将 Gateway 管理的技能写入 `$DSH_HOME/skills/<slug>/`，由 Harness 原生 `skill-filesystem` watcher 发现。登录时自动安装内置技能，并更新已安装的 Gateway 技能；普通市场技能须由用户主动安装。若目标目录存在未托管的同名 Skill，或托管文件被本地修改，Desktop 不覆盖它们并报告冲突。

其他第三方 Skill 只要由用户放入 Harness 用户级目录，就会由原生发现机制加载，并显示在「我的技能」中；不会因此上传到 Gateway。工作区级 Skill 继续由 Harness 正常使用，但不纳入 Hoshi 管理页。

市场不可用或本地冲突不会阻止 Desktop 登录；错误会记录在 Host 日志并显示于技能页面。

## 5. 登录响应

```json
{
  "token": "opaque-bearer-token",
  "tokenType": "Bearer",
  "expiresAt": 1760000000000,
  "user": {
    "id": "usr_...",
    "username": "alice",
    "displayName": "Alice",
    "role": "user",
    "active": true,
    "createdAt": 1760000000000,
    "updatedAt": 1760000000000
  },
  "providers": [
    {
      "id": "prv_...",
      "name": "DeepSeek Enterprise",
      "type": "deepseek",
      "baseUrl": "https://api.deepseek.com",
      "description": "Enterprise endpoint",
      "models": ["deepseek-chat", "deepseek-reasoner"],
      "enabled": true,
      "createdAt": 1760000000000,
      "updatedAt": 1760000000000,
      "keys": [
        {
          "id": "key_...",
          "label": "primary",
          "apiKey": "sk-...",
          "enabled": true
        }
      ]
    }
  ],
  "plugins": [
    {
      "id": "plg_...",
      "name": "web-search",
      "version": "1.0.0",
      "description": "Web search tool",
      "githubUrl": "https://github.com/example/web-search",
      "manifestUrl": "https://example.invalid/plugin.json",
      "checksum": "sha256:...",
      "enabled": true,
      "createdAt": 1760000000000,
      "updatedAt": 1760000000000
    }
  ]
}
```

| 字段 | 说明 |
|---|---|
| `token` | 后续调用网关客户端接口时使用的 bearer token |
| `tokenType` | 固定为 `Bearer` |
| `expiresAt` | token 过期时间，Unix 毫秒 |
| `user` | 当前用户的公开信息 |
| `user.role` | `admin` 或 `user` |
| `user.displayName` | 显示名 |
| `providers` | 当前用户可用的供应商 |
| `providers[].baseUrl` | 模型请求的基础地址 |
| `providers[].type` | 供应商协议类型 |
| `providers[].models` | 管理员维护的模型 ID 列表。未配置时为 `[]` |
| `providers[].keys` | 当前用户在该供应商下已启用的密钥 |
| `providers[].keys[].apiKey` | 完整模型 API key，属于敏感信息 |
| `plugins` | 已启用的插件元数据 |
| `plugins[].githubUrl` | GitHub 仓库地址 |
| `plugins[].manifestUrl` | 插件 manifest 地址，可为空 |
| `plugins[].checksum` | 插件校验值，可为空 |

`providers[].type` 只能是：

| 值 | 含义 |
|---|---|
| `deepseek` | DeepSeek 接口 |
| `openai-compatible` | OpenAI 兼容接口 |
| `anthropic` | Anthropic 接口 |
| `custom` | 自定义接口 |

客户端用它选择适配器。无法识别的类型按 `custom` 处理。

## 6. 客户端如何使用下发结果

1. `baseUrl` 作为该供应商的请求基础地址。
2. `keys[].apiKey` 作为模型 API key。同一供应商可能有多把密钥，客户端应选定一把已启用的密钥。
3. `type` 作为适配器选择依据。
4. `models` 作为该供应商可选的模型 ID。空数组表示管理员没有配置模型列表，不表示网关查询失败。
5. `plugins` 只作为目录信息。`githubUrl`、`manifestUrl` 和 `checksum` 留给客户端自己的安装流程。

模型请求不经过网关。网关当前也不提供更新包下发。

收到 `401 unauthorized` 时，清除本地 token 并重新登录。

## 7. 错误响应

```json
{
  "error": "error_code",
  "message": "Human-readable message"
}
```

| HTTP | error | 场景 |
|---|---|---|
| 400 | `invalid_request` | 字段缺失、类型错误、枚举非法、模型列表非法、GitHub 地址非法 |
| 400 | `invalid_json` | 请求体不是 JSON 对象 |
| 401 | `invalid_credentials` | 用户名或密码错误，或账号已停用 |
| 401 | `unauthorized` | token 缺失、过期或已撤销 |
| 403 | `forbidden` | 普通用户访问管理员接口 |
| 404 | `not_found` | 路由不存在 |
| 404 | `user_not_found` | 用户不存在 |
| 404 | `provider_not_found` | 供应商不存在 |
| 404 | `key_not_found` | 密钥分配不存在 |
| 404 | `plugin_not_found` | 插件不存在 |
| 409 | `user_exists` | 用户名已存在 |
| 413 | `payload_too_large` | 请求体超过 1 MiB |
| 500 | `internal_error` | 服务端未预期错误 |

管理后台表单在 CSRF 校验失败时返回 `invalid_csrf`。

## 8. 管理接口

客户端登录后通常不需要调用管理接口。管理接口只给管理员使用，详见 [README.md](../README.md)。

管理 API 使用 bearer token。管理后台使用 HttpOnly Cookie `hoshi_admin`。不要在浏览器脚本中读取这个 Cookie。

## 9. 本地联调

```bash
curl -X POST http://127.0.0.1:8787/api/v0/client/login \
  -H "Content-Type: application/json" \
  -d "{\"username\":\"alice\",\"password\":\"your-password\"}"
```

```bash
curl http://127.0.0.1:8787/api/v0/client/me \
  -H "Authorization: Bearer <token>"
```

```bash
curl http://127.0.0.1:8787/healthz
```

```bash
npm test
```

## 10. 安全注意事项

- 登录响应包含完整模型 API key，禁止写入日志、错误上报或会话记录。
- 生产环境必须使用 HTTPS。
- token 到期、用户停用或主动退出后，必须重新登录。