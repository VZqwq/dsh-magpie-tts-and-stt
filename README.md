# Magpie voice input and read aloud

A self-contained DeepSeek Harness bundle that adds two voice buttons backed by your local [Magpie](https://github.com/) gateway: a microphone in the composer for voice input, and a read-aloud action on assistant replies. The buttons use the official DSH voice icons. No DeepSeek account or API key, and no separate official voice bundle to enable.

## What it does

- Host half probes the Magpie gateway on activation, then every 50 seconds. It exposes same-origin routes for status, transcription, synthesis, and reading an assistant message's text.
- Client half draws its own buttons in the composer tool row and under each assistant reply. Nothing comes from the official voice-input or read-aloud UI bundles, so clicking a button never prompts you to enable another plugin.
- The buttons appear only while Magpie answers. If Magpie stops, they hide within about five seconds.
- Voice input records from the microphone, resamples to 16 kHz mono, sends the WAV to Magpie's `workbuddy/workbuddy-transcribe`, and inserts the transcript into the input box.
- Read aloud reads the clicked assistant message from the Session log, synthesizes it with Magpie's `workbuddy/workbuddy-tts`, and plays it in the browser.
- Audio and assistant text go only to your local Magpie gateway at `http://127.0.0.1:3425`.

## Requirements

- Magpie running locally at `http://127.0.0.1:3425` (the default). Loopback requests need no gateway key.
- DSH 0.3.0-rc.4 or newer in the 0.3.x line.

## Install

Install this bundle through **Plugins** in DSH and enable it. It is self-contained; nothing else needs installing.

## Usage

- **Voice input**: with a Session open, click the microphone in the composer, speak, then click again to stop. The transcript is inserted at the caret in the input box.
- **Read aloud**: click the speaker action under an assistant reply to hear it; click again to stop.

The buttons only show while Magpie is running.

## Configuration

Set these in the bundle `config` block in `cordis.patch.yml`:

| Key | Default | Meaning |
| --- | --- | --- |
| `baseUrl` | `http://127.0.0.1:3425/v1` | Magpie OpenAI-compatible API base URL |
| `sttModel` | `workbuddy/workbuddy-transcribe` | transcription model id |
| `ttsModel` | `workbuddy/workbuddy-tts` | speech synthesis model id |
| `voice` | `alloy` | preferred voice id |
| `checkIntervalMs` | `50000` | how often to recheck Magpie (ms) |
| `timeoutMs` | `5000` | health check timeout (ms) |

## License

MIT
