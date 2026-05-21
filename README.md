# English Coach CLI

程序员英语突围计划的专属教练命令行工具。

## 功能

- **每日交互式记录**：引导你完成所有必填项，自动生成 `archive/YYYY-MM-DD.md`
- **智能状态追踪**：自动计算周次、阶段、连续打卡天数、达标率
- **Coach Prompt 自动生成**：根据今日数据，自动生成可复制的 Coach A/B/C/D Prompt
- **缺课检测与重启**：自动识别断档，启动 Coach D 救援模式
- **里程碑提醒**：第 4 周、第 8 周自动提示测试
- **内置 AI 教练**：零依赖调用 OpenAI 兼容 API，自动生成 Prompt 并获取即时反馈
- **本地数据持久化**：所有数据保存在 `data/stats.json`，无需联网

## 安装

```bash
# 进入项目目录
cd e:/English/coach

# 无需安装依赖，纯 Node.js 内置模块
# 确保你有 Node.js 14+
node -v
```

## 使用方式

### 1. 日常每日记录（最常用）

```bash
npm start
# 或
node index.js
```

交互流程：
1. 显示当前状态（连续打卡、周次、阶段）
2. 根据阶段询问对应问题（第一阶段 8 题 / 第二阶段 12 题）
3. 自动生成 `archive/YYYY-MM-DD.md`
4. 自动生成 Coach Prompt
5. **可选：一键调用 AI 教练获取即时反馈**（无需手动复制粘贴）
6. 输出当日激励语

### 2. 查看帮助（所有命令一览）

```bash
npm run help
# 或
node index.js --help
# 或
node index.js -h
```

### 3. 查看当前状态

```bash
npm run status
# 或
node index.js --status
```

### 3. 缺课重启（缺课 2 天以上自动触发）

```bash
npm run reboot
# 或
node index.js --reboot
```

### 4. 直接调用 AI 教练（跳过填表）

基于今天已有的记录，直接生成 Prompt 并调用 AI，无需重新回答问题。

```bash
npm run coach
# 或
node index.js --coach
# 指定日期：
node index.js --coach 2026-05-21
```

### 5. 选择性编辑已有记录

只修改某些字段，保留其他内容不变。支持编辑后重新调用 AI。

```bash
npm run edit
# 或
node index.js --edit
# 指定日期：
node index.js --edit 2026-05-21
```

### 6. 每周日复盘

```bash
npm run review
# 或
node index.js --weekly
```

## 工作流程图

```
每天学习结束后
       |
       v
+------------------+
|  npm start       |
+------------------+
       |
       v
+------------------+
|  回答交互问题     |  <--- 5-8 分钟
+------------------+
       |
       v
+------------------+
|  自动生成 daily  |
|  log + progress  |
+------------------+
       |
       v
+------------------+
|  自动生成 Coach  |
|  Prompt          |
+------------------+
       |
       +------------------+------------------+
       |                                     |
       v                                     v
+------------------+              +------------------+
|  手动复制发给    |              |  一键调用内置    |
|  ChatGPT/Claude  |              |  AI 教练         |
+------------------+              +------------------+
                                            |
                                            v
                                   +------------------+
                                   |  即时获取反馈    |
                                   |  保存到 daily log|
                                   +------------------+
                                            |
                                            v
                                   +------------------+
                                   |  完成闭环        |
                                   +------------------+
```

## 文件结构

```
coach/
├── index.js              # 主入口
├── package.json          # 项目配置
├── lib/
│   ├── prompts.js        # Coach A/B/C/D Prompt 生成器
│   ├── stats.js          # 数据统计与里程碑逻辑
│   ├── logger.js         # 文件写入与 progress 更新
│   ├── ui.js             # 终端交互与激励系统
│   ├── ai.js             # 零依赖 OpenAI 兼容客户端
│   └── config.js         # 配置文件读写
├── data/
│   ├── stats.json        # 本地数据库（自动创建）
│   └── daily/            # 每日原始数据 JSON（供 --coach 和 --edit 使用）
│       └── 2026-05-21.json
├── config.json           # AI 中转站配置（首次使用时创建）
└── README.md
```

## 数据说明

`data/stats.json` 是你的本地数据库，包含：

- `startDate`: 计划开始日期
- `totalDays`: 累计学习天数
- `streak`: 当前连续打卡天数
- `longestStreak`: 历史最高连续天数
- `currentWeek`: 当前周次
- `phase`: 当前阶段
- `totalMinutes`: 累计学习分钟数
- `milestones`: 里程碑达成状态

**不要手动修改此文件**，让 CLI 自动维护。

## AI 教练配置

CLI 内置了零依赖的 OpenAI 兼容客户端。首次调用 AI 反馈时，会引导你输入配置：

### 交互式配置（推荐）

运行 `npm start` 完成记录后，当询问"是否调用 AI 教练"时选择 **y**，按提示输入：

```
中转站 Base URL（如 https://api.xxx.com/v1）：https://你的中转站.com/v1
API Key：sk-你的密钥
模型名称（默认 gpt-4o-mini）：gpt-4o-mini
以后是否自动调用 AI 反馈？（每日不再询问）：y
```

配置会自动保存到 `coach/config.json`。

### 手动配置

直接创建 `coach/config.json`：

```json
{
  "baseURL": "https://api.xxx.com/v1",
  "apiKey": "sk-你的密钥",
  "model": "gpt-4o-mini",
  "autoCoach": true
}
```

| 字段 | 说明 |
|------|------|
| `baseURL` | 中转站地址，必须以 `/v1` 结尾 |
| `apiKey` | 你的 API 密钥 |
| `model` | 模型名称，任意 OpenAI 兼容模型均可 |
| `autoCoach` | `true` 则每日自动调用，不再询问；`false` 则每次询问 |

仓库中已提供模板文件：

- `config.example.json`：AI 配置模板
- `telegram-env.example.ps1`：Telegram Bot 启动环境变量模板

推荐做法：

```powershell
Copy-Item .\config.example.json .\config.json
```

### 安全提示

`config.json` 包含你的 API Key，**不要提交到 Git**。已在 `package.json` 中将其排除（如有需要可添加 `.gitignore`）。

## IM 平台接入（Bot 模式）

CLI 内置了一个 HTTP 服务层 `server.js`，零依赖，可将核心能力暴露为 Webhook API，接入任意 IM 平台。

注意：
- `server.js` 提供的是通用 IM Webhook API，入口是 `/webhook`
- `telegram-bot.js` 是 Telegram 专用入口，入口是 `/telegram/webhook`
- Telegram 模式下不要再运行旧的轮询逻辑；当前实现已经改为 Webhook

### 启动服务

```bash
npm run serve
# 或
COACH_TOKEN=your-secret COACH_PORT=3456 node server.js
```

启动后会暴露以下端点：

| 端点 | 方法 | 认证 | 用途 |
|------|------|------|------|
| `/health` | GET | 无需 | 健康检查 |
| `/api/status` | GET | 无需 | 获取当前学习状态 |
| `/webhook` | POST | 需 Token | IM 平台消息接入点 |
| `/api/coach` | POST | 需 Token | 直接调用 AI 教练 |

### Webhook 请求格式

```bash
curl -X POST http://localhost:3456/webhook \
  -H "Authorization: Bearer your-token" \
  -d '{
    "message": "status",
    "date": "2026-05-21"
  }'
```

响应：

```json
{
  "success": true,
  "command": "status",
  "text": "📊 当前状态\n连续打卡：1 天\n...",
  "data": { ... }
}
```

### 接入主流 IM 平台

**通用步骤**：
1. 本地启动 `npm run serve`
2. 使用 ngrok 暴露到公网：`npx ngrok http 3456`
3. 将 ngrok 地址填入 IM 平台的 Webhook/Bot 配置

**Telegram Bot**（推荐个人使用）：

这套 Telegram 接入方式不是轮询，而是：
- 本地启动 `telegram-bot.js`
- 用 `ngrok` 暴露本地 `3457` 端口到公网
- 自动把 `https://<ngrok域名>/telegram/webhook` 注册给 Telegram

也就是说，Telegram 发来的消息会先到 ngrok，再转发到你本地的 Bot 服务。

#### 1. 准备 Telegram Bot Token

1. 在 Telegram 搜索 [@BotFather](https://t.me/BotFather)
2. 发送 `/newbot`
3. 按提示创建 Bot
4. 复制 BotFather 返回的 token

格式类似：

```text
123456789:AAEexampleToken
```

#### 2. 安装并初始化 ngrok

如果你还没安装 ngrok，可以用：

```powershell
winget install --id Ngrok.Ngrok --source winget
```

安装后先注册/登录 ngrok 后台：

- 控制台首页：https://dashboard.ngrok.com/
- Authtoken 页面：https://dashboard.ngrok.com/get-started/your-authtoken

复制你的 authtoken 后，在本机执行：

```powershell
ngrok config add-authtoken <你的_ngrok_authtoken>
```

执行成功后，本地会生成配置文件：

```text
C:\Users\<你的用户名>\AppData\Local\ngrok\ngrok.yml
```

#### 3. 代理注意事项（很重要）

这个项目里：
- `ngrok` 必须尽量直连
- `telegram-bot.js` 往往需要通过本地代理访问 `api.telegram.org`

如果你在中国大陆网络环境下运行，通常需要给 Bot 进程设置代理，例如：

```powershell
$env:HTTP_PROXY="http://127.0.0.1:7897"
$env:HTTPS_PROXY="http://127.0.0.1:7897"
```

注意：
- 这里的 `7897` 需要替换成你本机代理软件的实际 HTTP 代理端口
- 脚本 `npm run telegram:auto` 会自动把代理只留给 Bot 进程
- 它会在启动 ngrok 时临时清空 `HTTP_PROXY/HTTPS_PROXY`

原因：
- Telegram Bot 访问 `api.telegram.org` 可能需要代理
- 但 **ngrok 免费版** 不能在 HTTP/S 代理后运行，否则会报 `ERR_NGROK_9009`

#### 4. 推荐启动方式：自动模式

这是最推荐的本地运行方式：

```powershell
cd E:\English\coach
$env:TELEGRAM_BOT_TOKEN="你的 Telegram Bot Token"
$env:HTTP_PROXY="http://127.0.0.1:7897"
$env:HTTPS_PROXY="http://127.0.0.1:7897"
npm run telegram:auto
```

自动模式会做这些事：
- 自动停止旧的 ngrok 进程，避免端口和本地 API 混乱
- 自动启动 `ngrok http 3457`
- 自动读取 ngrok 日志或本地 API，拿到公网 HTTPS 地址
- 自动拼出 `TELEGRAM_WEBHOOK_URL=https://<ngrok域名>/telegram/webhook`
- 如果你没设置 `TELEGRAM_WEBHOOK_SECRET`，自动为当前会话生成一个
- 自动启动 Telegram Bot
- 自动调用 Telegram `setWebhook`

如果成功，你会看到类似：

```text
Telegram webhook URL:
  https://xxxx.ngrok-free.dev/telegram/webhook

Starting Telegram bot...
Webhook 注册结果: ok
```

#### 5. 手动模式

如果你不想用自动模式，也可以手动分两步启动。

先单独启动 ngrok：

```powershell
ngrok http 3457
```

然后找到控制台里显示的公网地址，例如：

```text
https://abcd-1234.ngrok-free.dev
```

再手动启动 Bot：

```powershell
cd E:\English\coach
$env:TELEGRAM_BOT_TOKEN="你的 Telegram Bot Token"
$env:TELEGRAM_WEBHOOK_URL="https://abcd-1234.ngrok-free.dev/telegram/webhook"
$env:TELEGRAM_WEBHOOK_SECRET="你自己定义的一串随机字符串"
$env:HTTP_PROXY="http://127.0.0.1:7897"
$env:HTTPS_PROXY="http://127.0.0.1:7897"
npm run telegram
```

`TELEGRAM_WEBHOOK_SECRET` 说明：
- 这是你自己定义的 secret，不是 Telegram 给你的
- 作用是让你的 `/telegram/webhook` 只接受 Telegram 带 secret 的请求
- 建议设置成随机字符串
- 不设置也能运行，`telegram:auto` 会自动为当前会话生成一个

#### 6. 运行成功后会发生什么

程序启动后会自动完成这些事：
- 本地监听 `http://0.0.0.0:3457`
- Telegram webhook 入口固定为 `/telegram/webhook`
- 自动注册 webhook 到 Telegram
- 普通消息走上下文对话
- 回复时显示 `typing`
- 回复内容按流式方式持续编辑同一条消息
- 不同 update 并行处理，不再轮询

#### 7. 检查 webhook 是否注册成功

可以手动调用 Telegram 官方接口：

```bash
curl https://api.telegram.org/bot<TOKEN>/getWebhookInfo
```

如果返回里有你当前的 ngrok URL，例如：

```text
https://xxxx.ngrok-free.dev/telegram/webhook
```

就说明 Telegram 已经成功指向你的本地服务。

#### 8. 常见报错

**报错：`Webhook 注册失败: connect ETIMEDOUT ...`**

说明 Bot 进程访问 `api.telegram.org` 超时，通常是没设置代理。

处理方式：

```powershell
$env:HTTP_PROXY="http://127.0.0.1:7897"
$env:HTTPS_PROXY="http://127.0.0.1:7897"
npm run telegram:auto
```

**报错：`ERR_NGROK_9009`**

说明 ngrok 本身继承了代理，而你的 ngrok 免费计划不支持在 HTTP/S 代理后运行。

处理方式：
- 使用 `npm run telegram:auto`
- 不要手动让 ngrok 在带代理的终端里直接运行

**报错：`ERR_NGROK_121`**

说明 ngrok 版本太旧，需要升级。

处理方式：

```powershell
ngrok update
```

**报错：拿不到 ngrok 公网 URL**

通常是以下原因之一：
- 没有执行 `ngrok config add-authtoken`
- ngrok 没成功启动
- 旧 ngrok 进程残留导致本地 API 端口混乱

优先使用：

```powershell
npm run telegram:auto
```

**飞书 Bot**（国内推荐）：
1. 在[飞书开放平台](https://open.feishu.cn/)创建企业自建应用
2. 事件订阅 URL 填入：`https://<NGROK_URL>/webhook`
3. 订阅 `im.message.receive_v1` 事件

**Discord Bot**：
1. 在 [Discord Developer Portal](https://discord.com/developers/applications) 创建 Application
2. 使用 Interactions Endpoint URL 填入 Webhook 地址

### 安全建议

- **本地运行 + ngrok**：数据不上云，最安全。适合个人使用。
- **部署到 VPS**：如需 24h 在线，可部署到自有服务器，但请设置强 Token。
- **不要把 API Key 部署到 Serverless**：Vercel/Cloudflare Workers 等公网环境有 Key 泄露风险，不推荐。

### Telegram 一键检查清单

如果你只是想最快跑起来，按这个顺序做：

1. 在 BotFather 创建 Bot，拿到 `TELEGRAM_BOT_TOKEN`
2. 在 ngrok 后台拿到 authtoken
3. 执行：

```powershell
ngrok config add-authtoken <你的_ngrok_authtoken>
```

4. 如果 Telegram 需要代理，执行：

```powershell
$env:HTTP_PROXY="http://127.0.0.1:7897"
$env:HTTPS_PROXY="http://127.0.0.1:7897"
```

5. 启动：

```powershell
cd E:\English\coach
$env:TELEGRAM_BOT_TOKEN="你的 Telegram Bot Token"
npm run telegram:auto
```

6. 看到 `Webhook 注册结果: ok` 后，去 Telegram 给 Bot 发消息

## 与文档系统的联动

CLI 自动生成和更新的文件：

| CLI 动作 | 影响的文件 |
|---------|-----------|
| `npm start` | `archive/YYYY-MM-DD.md`, `data/daily/YYYY-MM-DD.json`, `data/stats.json`, `progress.md` |
| `npm run coach` | 调用 AI，覆盖保存反馈到 `archive/YYYY-MM-DD.md` |
| `npm run edit` | 更新 `archive/YYYY-MM-DD.md` 和 `data/daily/YYYY-MM-DD.json` |
| `npm run review` | 生成 Coach C Prompt（需手动发送） |
| `npm run reboot` | `data/stats.json`（重置 streak） |

## 故障排除

**Q: 提示 "读取 stats.json 失败"**
A: 删除 `data/stats.json` 重新运行即可，系统会自动重建。

**Q: 今天记录错了想修改**
A: 使用 `npm run edit`，进入选择性编辑模式。只改你想改的字段（如时长、素材、感悟），回车保留原值。编辑完成后可选择是否重新调用 AI 教练。

**Q: AI 反馈保存后想重新生成**
A: 使用 `npm run coach`，基于已有记录重新调用 AI。保存时会**覆盖**旧的 AI 反馈，不会重复追加。

**Q: 第几周算错了**
A: 检查 `data/stats.json` 中的 `startDate`，它决定了一切周次计算。如需调整，手动修改 startDate 为正确日期（格式：YYYY-MM-DD）。

**Q: AI 调用失败**
A: 常见原因：
1. `baseURL` 错误：必须以 `/v1` 结尾，如 `https://api.xxx.com/v1`
2. 网络问题：中转站可能需要代理
3. 模型名称错误：确认你的中转站支持该模型
4. API Key 无效：检查是否过期或被重置

你可以随时选择不调用 AI，手动复制 Prompt 发给其他 AI。

**Q: 如何切换模型或更换 API Key？**
A: 直接修改 `coach/config.json`，或删除它让 CLI 下次重新引导配置。

## 提示

- 所有交互问题都支持**回车跳过**，不必每个都填。
- 生成的 Coach Prompt 可以直接发给 ChatGPT/Claude，也可以发给我（你的专属指导）。
- 建议把 `npm start` 加入你的每日关机/下班仪式。
