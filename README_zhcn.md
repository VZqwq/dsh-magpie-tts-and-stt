[English](README.md) | *简体中文* | [繁体中文](README_zhtw.md)

# Magpie 语音输入与朗读

一个 DSH 插件，用本机 Magpie 网关驱动语音输入和朗读按钮，图标沿用 DSH 官方语音图标。不需要 DeepSeek 账号或 API Key，也不需要启用官方语音输入或朗读 bundle。

## 功能

- 启用时探测本机 Magpie 网关（默认 `http://127.0.0.1:3425`），之后每 50 秒复检一次。只有 Magpie 有响应时按钮才显示。
- 在输入框工具栏加一个麦克风按钮。录音重采样成 16 kHz 单声道 WAV，发给 Magpie 的 `workbuddy/workbuddy-transcribe`，识别文字插进输入框。
- 在每条助手回复下加一个朗读按钮。回复文本从会话日志读出，用 Magpie 的 `workbuddy/workbuddy-tts` 合成，在浏览器里播放。
- 按钮与 Host 路由都是插件自带的，点击不会提示去开启别的插件。音频和文本只发往本机 Magpie 网关。

## 前置条件

- 本机 Magpie 运行在 `http://127.0.0.1:3425`。回环请求不需要网关密钥。
- DSH 0.3.0-rc.4 或 0.3.x 更新版本。

## 用法

在**插件**页面安装本 bundle 并启用。打开会话后，点输入框的麦克风开始录音，再点一次停止；点助手回复下方的朗读按钮播放，再点一次停止。

## 配置

在 bundle 的 `cordis.patch.yml` 里设置插件行配置：

```yaml
config:
  baseUrl: http://127.0.0.1:3425/v1
  sttModel: workbuddy/workbuddy-transcribe
  ttsModel: workbuddy/workbuddy-tts
  voice: alloy
  checkIntervalMs: 50000
  timeoutMs: 5000
```

- `baseUrl`：Magpie OpenAI 兼容接口基地址。默认 `http://127.0.0.1:3425/v1`。
- `sttModel`：语音识别模型 id。默认 `workbuddy/workbuddy-transcribe`。
- `ttsModel`：语音合成模型 id。默认 `workbuddy/workbuddy-tts`。
- `voice`：首选音色 id。默认 `alloy`。
- `checkIntervalMs`：复检 Magpie 的间隔，单位毫秒。默认 `50000`。
- `timeoutMs`：健康检查超时，单位毫秒。默认 `5000`。
