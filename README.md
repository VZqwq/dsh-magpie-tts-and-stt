*English* | [简体中文](README_zhcn.md) | [繁体中文](README_zhtw.md)

# Magpie voice input and read aloud

A DSH plugin that adds voice input and read aloud buttons backed by the local Magpie gateway. Its icon uses the official Magpie mark in the center with the official read-aloud icon at the top left and the official voice-input icon at the bottom right. No DeepSeek account or API key is needed, and the official voice-input or read-aloud bundles do not need to be enabled.

## What it does

- Probes the local Magpie gateway (`http://127.0.0.1:3425` by default) on enable, then rechecks every 50 seconds. Buttons show only while Magpie answers.
- Adds a microphone button to the composer tool row. Clicking it requests microphone access first and enters the recording state only after access is granted. Audio is captured as 16 kHz mono PCM; while recording, the accumulated audio is sent to Magpie's `workbuddy/workbuddy-transcribe` about every 0.6 seconds and the live transcript keeps updating in the input box (preferring a pause boundary when available, otherwise refreshing on the interval). Stopping replaces it with the final transcript after a 250 ms grace period and trailing silence padding, avoiding cuts in the middle of a word.
- Adds a read aloud action under each assistant reply. The reply text is read from the Session log, split into sentence segments of about 100 characters, synthesized segment by segment with Magpie's `workbuddy/workbuddy-tts`, and scheduled back-to-back with Web Audio for gapless playback; playback starts as soon as the first segment is ready while later segments are prefetched, and clicking again stops it.
- Serves its own buttons and Host routes, so clicking them never prompts to enable another plugin. Audio and text go only to your local Magpie gateway.

## Requirements

- Magpie running locally at `http://127.0.0.1:3425`. Loopback requests need no gateway key.
- DSH 0.3.0-rc.4 or newer in the 0.3.x line.

## Usage

Install the bundle from **Plugins** and enable it. With a Session open, click the microphone in the composer, allow microphone access, and speak; the transcript updates in the input box while you talk. Click again to stop and keep the final text. Click the speaker under an assistant reply to hear it and click again to stop. Button tooltips are in Chinese.

## Configuration

In the bundle's `cordis.patch.yml`, set the plugin row config:

```yaml
config:
  baseUrl: http://127.0.0.1:3425/v1
  sttModel: workbuddy/workbuddy-transcribe
  ttsModel: workbuddy/workbuddy-tts
  voice: alloy
  checkIntervalMs: 50000
  timeoutMs: 5000
```

- `baseUrl`: Magpie OpenAI-compatible API base URL. Defaults to `http://127.0.0.1:3425/v1`.
- `sttModel`: transcription model id. Defaults to `workbuddy/workbuddy-transcribe`.
- `ttsModel`: speech synthesis model id. Defaults to `workbuddy/workbuddy-tts`.
- `voice`: preferred voice id. Defaults to `alloy`.
- `checkIntervalMs`: how often to recheck Magpie in milliseconds. Defaults to `50000`.
- `timeoutMs`: health check timeout in milliseconds. Defaults to `5000`.
