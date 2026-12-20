# Magpie 语音输入与朗读

一个自包含的 DeepSeek Harness bundle，在输入框加麦克风按钮做语音输入，在每条助手回复下加朗读按钮，后端走你本机的 [Magpie](https://github.com/) 网关。按钮用的是 DSH 官方语音图标。不需要 DeepSeek 账号或 API Key，也不需要另外启用官方语音 bundle。

## 功能

- Host 半在启用时探测 Magpie，之后每 50 秒复检一次，提供同源路由给按钮调用：状态、转写、合成、读取助手消息文本。
- Client 半自己画按钮，放在输入框工具栏和每条助手回复下方。按钮不来自官方语音输入或朗读 UI bundle，所以点击不会提示去开别的插件。
- 只有 Magpie 有响应时按钮才出现；Magpie 停掉后大约五秒内隐藏。
- 语音输入从麦克风录音，重采样到 16 kHz 单声道，把 WAV 发给 Magpie 的 `workbuddy/workbuddy-transcribe`，识别文字插进输入框。
- 朗读从会话日志读出被点的助手消息，用 Magpie 的 `workbuddy/workbuddy-tts` 合成，在浏览器里播放。
- 音频和助手文本只发往本机 `http://127.0.0.1:3425` 的 Magpie 网关。

## 前置条件

- 本机 Magpie 运行在 `http://127.0.0.1:3425`（默认值）。回环请求不需要网关密钥。
- DSH 0.3.0-rc.4 或 0.3.x 更新版本。

## 安装

在 DSH 的**插件**页面安装本 bundle 并启用。它自包含，不需要装别的东西。

## 用法

- **语音输入**：打开会话后点输入框的麦克风，说话，再点一次停止，识别文字会插到光标处。
- **朗读**：点助手回复下方的朗读按钮播放，再点一次停止。

两个按钮都只在 Magpie 运行时显示。

## 配置

在 `cordis.patch.yml` 的 bundle `config` 块里设置：

| 键 | 默认值 | 含义 |
| --- | --- | --- |
| `baseUrl` | `http://127.0.0.1:3425/v1` | Magpie OpenAI 兼容接口基地址 |
| `sttModel` | `workbuddy/workbuddy-transcribe` | 语音识别模型 id |
| `ttsModel` | `workbuddy/workbuddy-tts` | 语音合成模型 id |
| `voice` | `alloy` | 首选音色 id |
| `checkIntervalMs` | `50000` | 复检 Magpie 的间隔（毫秒） |
| `timeoutMs` | `5000` | 健康检查超时（毫秒） |

## 许可证

MIT
