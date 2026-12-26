[English](README.md) | *简体中文* | [繁体中文](README_zhtw.md)

# Magpie 语音输入与朗读

一个 DSH 插件，用本机 Magpie 网关驱动语音输入和朗读按钮，插件图标以 Magpie 官方标志为主体，左上角与右下角分别放官方朗读与语音输入图标。不需要 DeepSeek 账号或 API Key，也不需要启用官方语音输入或朗读 bundle。

## 功能

- 启用时探测本机 Magpie 网关（默认 `http://127.0.0.1:3425`），之后每 50 秒复检一次。只有 Magpie 有响应时按钮才显示。
- 在输入框工具栏加一个麦克风按钮。点击后先申请麦克风权限，授权完成才进入录音状态；录音采集为 16 kHz 单声道 PCM，录音期间约每 0.6 秒把累计音频发给 Magpie 的 `workbuddy/workbuddy-transcribe`，识别出的文字会随说话持续实时更新到输入框（有停顿优先在静音边界切分，没有停顿也按间隔刷新），停止后再用最终识别结果替换。停止时会多等 250 毫秒收尾并补一段尾部静音，避免在咬字中间截断导致重复。
- 在每条助手回复下加一个朗读按钮。回复文本从会话日志读出，按句子切分成约 100 字一段，用 Magpie 的 `workbuddy/workbuddy-tts` 逐段合成，通过 Web Audio 按时间轴无缝排队播放；首段合成好就开始播，后续段落边播边预取，再点一次停止。
- 按钮与 Host 路由都是插件自带的，点击不会提示去开启别的插件。音频和文本只发往本机 Magpie 网关。

## 前置条件

- 本机 Magpie 运行在 `http://127.0.0.1:3425`。回环请求不需要网关密钥。
- DSH 0.3.0-rc.4 或 0.3.x 更新版本。

## 用法

在**插件**页面安装本 bundle 并启用。打开会话后，点输入框的麦克风，允许麦克风权限后开始录音，说话时输入框会实时出现并更新文字，再点一次停止并得到最终文本；点助手回复下方的朗读按钮播放，再点一次停止。按钮悬停提示为中文。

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
