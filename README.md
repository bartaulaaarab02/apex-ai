# Apex AI

Apex AI is a cross-platform desktop assistant that starts at login and waits for **“Hey Apex”** or its global text hotkey. It sends typed or spoken requests to a configured cloud AI provider and can analyze a single app window that you select for each capture.

## What it does

- Opens or hides with **Ctrl/⌘ + Shift + Space**.
- Listens for **“Hey Apex”** using an offline speech model. Audio stays on your device; recognized request text is sent to your AI provider after the wake phrase. The model (about 50 MB) downloads once on first launch.
- Opens its chat from the global hotkey for text requests. Apex does not monitor keystrokes or text entered in other apps.
- Captures only the specific app window you choose from the permission picker. Each capture requires a new selection and is sent only with your next text prompt.
- Stores the API key encrypted using Electron's operating-system secure storage.
- Can start at login so the hotkey remains available; this can be disabled in Settings.
- Quits with **Ctrl/⌘ + Shift + Q** or from Settings.

Apex does not save or transmit microphone audio, capture screens in the background, or take actions in other apps. The voice listener runs locally only when enabled; a recognized spoken request is sent as text after “Hey Apex.” Text requests require Send. App-window capture always requires your selection.

## Setup

1. Install Node.js 22+ and npm.
2. Run `npm install`.
3. Run `npm run dev`.
4. Open Settings, enter an API base URL, model, and API key, then save.

The default provider settings target the OpenAI API. Other providers that implement the OpenAI-compatible `/chat/completions` endpoint can be configured in Settings.
Your chosen provider may charge for API usage.

On Linux, secure key storage requires a working Secret Service or KWallet. Apex refuses to save API keys when Electron would otherwise use its insecure `basic_text` backend. The operating system asks for microphone permission when local voice wake is enabled.

## Package the app

Run `npm run package`. Electron Builder creates platform-specific installers in `release/` for the platform on which it is run.

## Privacy

Typed prompts, recognized voice-request text, and any selected app-window screenshot are sent to the configured API provider. Microphone audio is processed locally and discarded; Apex keeps conversation history in memory only. API keys are encrypted locally and are not included in logs or source code.
