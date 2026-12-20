*English* | [简体中文](README_zhcn.md) | [繁体中文](README_zhtw.md)

# Magpie voice input and read aloud

A DSH plugin that adds voice input and read aloud buttons backed by the local Magpie gateway, using the official DSH voice icons. No DeepSeek account or API key is needed, and the official voice-input or read-aloud bundles do not need to be enabled.

## What it does

- Probes the local Magpie gateway (`http://127.0.0.1:3425` by default) on enable, then rechecks every 50 seconds. Buttons show only while Magpie answers.
- Adds a microphone button to the composer tool row. Recording is resampled to 16 kHz mono WAV, sent to Magpie's `workbuddy/workbuddy-transcribe`, and the transcript is inserted into the input box.
- Adds a read aloud action under each assistant reply. The reply text is read from the Session log, synthesized by Magpie's `workbuddy/workbuddy-tts`, and played in the browser.
- Serves its own buttons and Host routes, so clicking them never prompts to enable another plugin. Audio and text go only to your local Magpie gateway.

## Requirements

- Magpie running locally at `http://127.0.0.1:3425`. Loopback requests need no gateway key.
- DSH 0.3.0-rc.4 or newer in the 0.3.x line.

## Usage

Install the bundle from **Plugins** and enable it. With a Session open, click the microphone in the composer to record and click again to stop. Click the speaker under an assistant reply to hear it and click again to stop.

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
