[English](README.md) | [简体中文](README_zhcn.md) | *繁体中文*

# Magpie 語音輸入與朗讀

一個 DSH 外掛，用本機 Magpie 閘道驅動語音輸入和朗讀按鈕，外掛圖示以 Magpie 官方標誌為主體，左上角與右下角分別放官方朗讀與語音輸入圖示。不需要 DeepSeek 帳號或 API Key，也不需要啟用官方語音輸入或朗讀 bundle。

## 功能

- 啟用時探測本機 Magpie 閘道（預設 `http://127.0.0.1:3425`），之後每 50 秒複檢一次。只有 Magpie 有回應時按鈕才顯示。
- 在輸入框工具列加一個麥克風按鈕。點擊後先申請麥克風權限，授權完成才進入錄音狀態；錄音採集為 16 kHz 單聲道 PCM，錄音期間約每 0.6 秒把累計音訊送給 Magpie 的 `workbuddy/workbuddy-transcribe`，辨識出的文字會隨說話持續即時更新到輸入框（有停頓優先在靜音邊界切分，沒有停頓也按間隔刷新），停止後再用最終辨識結果替換。停止時會多等 250 毫秒收尾並補一段尾部靜音，避免在咬字中間截斷導致重複。
- 在每條助手回覆下加一個朗讀按鈕。回覆文字從工作階段日誌讀出，按句子切分成約 100 字一段，用 Magpie 的 `workbuddy/workbuddy-tts` 逐段合成，透過 Web Audio 按時間軸無縫排隊播放；首段合成好就開始播，後續段落邊播邊預取，再點一次停止。
- 按鈕與 Host 路由都是外掛自帶的，點擊不會提示去開啟其他外掛。音訊和文字只送往本機 Magpie 閘道。

## 前置條件

- 本機 Magpie 執行在 `http://127.0.0.1:3425`。回環請求不需要閘道金鑰。
- DSH 0.3.0-rc.4 或 0.3.x 更新版本。

## 用法

在**外掛**頁面安裝本 bundle 並啟用。開啟工作階段後，點輸入框的麥克風，允許麥克風權限後開始錄音，說話時輸入框會即時出現並更新文字，再點一次停止並得到最終文字；點助手回覆下方的朗讀按鈕播放，再點一次停止。按鈕懸停提示為中文。

## 設定

在 bundle 的 `cordis.patch.yml` 裡設定外掛列設定：

```yaml
config:
  baseUrl: http://127.0.0.1:3425/v1
  sttModel: workbuddy/workbuddy-transcribe
  ttsModel: workbuddy/workbuddy-tts
  voice: alloy
  checkIntervalMs: 50000
  timeoutMs: 5000
```

- `baseUrl`：Magpie OpenAI 相容 API 基底位址。預設 `http://127.0.0.1:3425/v1`。
- `sttModel`：語音辨識模型 id。預設 `workbuddy/workbuddy-transcribe`。
- `ttsModel`：語音合成模型 id。預設 `workbuddy/workbuddy-tts`。
- `voice`：偏好音色 id。預設 `alloy`。
- `checkIntervalMs`：複檢 Magpie 的間隔，單位毫秒。預設 `50000`。
- `timeoutMs`：健康檢查逾時，單位毫秒。預設 `5000`。
