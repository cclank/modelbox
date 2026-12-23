<p align="center">
  <h1 align="center">ModelBox</h1>
  <p align="center">用于上下文调试、流量抓包与安全 Mock 的 OpenAI 协议代理。</p>
</p>

<p align="center">
  <a href="./README.md"><img alt="English" src="https://img.shields.io/badge/Language-English-111827?style=for-the-badge"></a>
  <a href="./README.zh-CN.md"><img alt="简体中文" src="https://img.shields.io/badge/语言-简体中文-2563EB?style=for-the-badge"></a>
</p>

<p align="center">
  <img alt="Node >=22" src="https://img.shields.io/badge/Node-%3E%3D22-339933?logo=node.js&logoColor=white">
  <img alt="OpenAI Compatible" src="https://img.shields.io/badge/OpenAI-Compatible-0EA5E9">
  <img alt="Modes" src="https://img.shields.io/badge/Modes-mock%20%7C%20passthrough-7C3AED">
</p>

[岚叔（Lanshu / cclank）](https://lanshuagent.com/)开发了 ModelBox，用它记录过 [OpenClaw 的首轮请求](https://lanshuagent.com/essays/x-2026642519476547588/)和 [Hermes 读取 AGENTS.md 的过程](https://lanshuagent.com/essays/x-2044235018567069697/)。

### 三次请求，测清上下文长度

用 Node.js 22 或以上版本，在仓库根目录打开两个终端。先启动本地 mock 服务，再运行[对照脚本](examples/context-probe.mjs)。只发送合成数据，无需密钥。

```sh
# Terminal 1 · macOS / Linux
MODELBOX_PORT=18787 MODELBOX_MODE=mock MODELBOX_CAPTURE=false npm start

# Terminal 2
node examples/context-probe.mjs
```

先发 hi，再加系统指令，最后加一个工具定义。最后两次的 `promptChars` 都是 87，完整请求体从 133 字节增加到 265 字节。[对照结果与计量方法](https://lanshuagent.com/agent/#lab)。

## 为什么用 ModelBox

ModelBox 放在 Agent 和模型服务商之间，让你看到“真正送给模型的内容”。

- 全量请求/响应按 JSONL 落盘，并带 `traceId`
- `mock` 与 `passthrough` 运行时可切换，无需重启
- 保持 OpenAI 兼容接口，不用改客户端调用方式
- 调试上下文时不污染上游模型真实行为

## 功能

| 能力 | 说明 |
|---|---|
| OpenAI 兼容接口 | `POST /v1/responses`、`POST /v1/chat/completions`、`GET /v1/models` |
| 运行时控制 | `GET/POST /admin/state` 动态切换模式、抓包、上游配置 |
| 结构化日志 | 请求/响应统一 JSONL，包含摘要与摘要哈希 |
| Mock 模式 | 固定返回 `DEBUG_CONTEXT_SUMMARY {...}` |
| 透传模式 | 无缝转发到真实上游模型服务 |

## 架构

```mermaid
flowchart LR
  A[Agent / App] -->|OpenAI API| B[ModelBox]
  B -->|passthrough| C[上游模型服务]
  B -->|JSONL 抓包| D[(logs/modelbox.jsonl)]
  E[管理接口] -->|/admin/state| B
```

## 快速开始

### 1. Mock 模式启动

```bash
MODELBOX_MODE=mock npm start
```

默认监听：`127.0.0.1:8787`。

### 2. 透传模式启动

```bash
MODELBOX_MODE=passthrough \
MODELBOX_UPSTREAM_BASE_URL=https://api.openai.com \
MODELBOX_UPSTREAM_API_KEY="$OPENAI_API_KEY" \
npm start
```

注意：`MODELBOX_UPSTREAM_BASE_URL` 应该填服务根地址。OpenAI 场景请用 `https://api.openai.com`，不要带 `/v1`。

### 3. Gemini（OpenAI 兼容端点）

Gemini 的 OpenAI 兼容端点通常期望 `/chat/completions`（不带本地 `/v1` 前缀）。  
通过 `MODELBOX_UPSTREAM_STRIP_PREFIX=/v1`，ModelBox 会把本地 `/v1/chat/completions` 转发为上游 `/chat/completions`。

```bash
MODELBOX_MODE=passthrough \
MODELBOX_UPSTREAM_BASE_URL=https://generativelanguage.googleapis.com/v1beta/openai \
MODELBOX_UPSTREAM_API_KEY="$GEMINI_API_KEY" \
MODELBOX_UPSTREAM_STRIP_PREFIX=/v1 \
npm start
```

## OpenClaw 接入

### 配置 provider

```bash
openclaw config set models.providers.modelbox --json '{
  "baseUrl": "http://127.0.0.1:8787/v1",
  "api": "openai-responses",
  "apiKey": "modelbox-local",
  "models": [
    {
      "id": "debug-model",
      "name": "debug-model",
      "reasoning": false,
      "input": ["text", "image"],
      "cost": { "input": 0, "output": 0, "cacheRead": 0, "cacheWrite": 0 },
      "contextWindow": 1000000,
      "maxTokens": 131072
    }
  ]
}'
```

### 在当前会话切换到 ModelBox

```bash
/model modelbox/debug-model
# 或
/new modelbox/debug-model
```

如果你启用了 `agents.defaults.models` 白名单，记得把 `modelbox/debug-model` 加进去，这样 `/model` 和会话覆盖才可用。

## 其他 Agent 通用接入

1. 把 base URL 指向 `http://127.0.0.1:8787/v1`
2. 保持现有 OpenAI SDK/客户端调用不变
3. 本地调试上下文用 `MODELBOX_MODE=mock`
4. 透明转发真实调用用 `MODELBOX_MODE=passthrough`

## 管理接口

### 查看当前状态

```bash
curl -s http://127.0.0.1:8787/admin/state
```

### 运行时更新状态

```bash
curl -s -X POST http://127.0.0.1:8787/admin/state \
  -H 'Content-Type: application/json' \
  -d '{
    "mode": "passthrough",
    "capture": true,
    "upstreamBaseUrl": "https://api.openai.com",
    "upstreamStripPrefix": "",
    "maxCaptureBytes": 4194304
  }'
```

如果设置了 `MODELBOX_ADMIN_TOKEN`，需要加：

```bash
-H 'Authorization: Bearer <token>'
```

## 环境变量

| 变量 | 默认值 | 说明 |
|---|---|---|
| `MODELBOX_BIND` | `127.0.0.1` | 监听地址 |
| `MODELBOX_PORT` | `8787` | 监听端口 |
| `MODELBOX_MODE` | `passthrough` | `mock` 或 `passthrough` |
| `MODELBOX_CAPTURE` | `true` | 是否开启 JSONL 抓包 |
| `MODELBOX_LOG_FILE` | `./logs/modelbox.jsonl` | 抓包日志文件 |
| `MODELBOX_MAX_CAPTURE_BYTES` | `2097152` | 响应抓包最大字节数 |
| `MODELBOX_UPSTREAM_BASE_URL` | 空 | 上游服务根地址（透传模式必填） |
| `MODELBOX_UPSTREAM_API_KEY` | 空 | 可选，上游 API Key 覆盖 |
| `MODELBOX_UPSTREAM_STRIP_PREFIX` | 空 | 可选，转发前剥离路径前缀（例如 `/v1`） |
| `MODELBOX_ADMIN_TOKEN` | 空 | 可选，管理接口鉴权令牌 |

抓包日志写入 `MODELBOX_LOG_FILE`（默认 `./logs/modelbox.jsonl`），相对路径按进程启动时的工作目录解析。

兼容说明：旧的 `SIDECAR_*` 变量仍然可用。

## 日志格式

每条 JSONL 记录会包含：

- `traceId`
- `direction`（`request` 或 `response`）
- `mode`（`mock` 或 `passthrough`）
- `path`、`method`、`status`
- `summary`（`messageCount`、`roles`、`toolsCount`、`imagesCount`、`promptChars`、`promptTokensApprox`）
- `body` 与 `bodySha256`

Mock 模式下输出文本是紧凑摘要：

```text
DEBUG_CONTEXT_SUMMARY {...}
```

## Prompt 拆解脚本

使用内置分析脚本可将一次请求切分为主要 Prompt 模块，并估算各模块 Token 成本。

```bash
npm run analyze:prompt -- --file logs/modelbox.jsonl
```

常用参数：

- `--traceId <id>`：按 traceId 精确分析
- `--index <n>`：按请求记录序号分析（`-1` 表示最新）
- `--json`：输出机器可读 JSON

## 进阶分析器（Python）

想要多条 record 总览、工具按 schema 体积排序、跨请求对比等进阶功能，可以用 [`tools/`](./tools/README.md) 下的 Python 分析器：

```bash
python3 tools/analyze.py logs/modelbox.jsonl            # 全部 record 总览
python3 tools/analyze.py logs/modelbox.jsonl tokens 0   # token 分布柱状图
python3 tools/analyze.py logs/modelbox.jsonl tools 0    # 工具按 schema 体积降序 + 占比
python3 tools/analyze.py logs/modelbox.jsonl diff 0 1   # 对比两条请求（前缀缓存命中检查）
python3 tools/analyze.py logs/modelbox.jsonl extract 0  # 把系统提示 / 消息 / 工具拆到文件
```

与 `summary.promptTokensApprox`（只统计 `messages`）不同，该分析器同时测量 `tools` 字段——现代 Agent 的 tools schema 经常和系统提示词体积相当甚至更大。完整命令与示例见 [`tools/README.md`](./tools/README.md)。
