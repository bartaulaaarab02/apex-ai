import { FormEvent, useEffect, useRef, useState } from "react";
import { createVoskClient } from "@lichess-org/vosk-browser";

type Message = {
  role: "user" | "assistant";
  content: string;
};

const starterMessage: Message = {
  role: "assistant",
  content: "Hi, I'm Apex. Ask me anything, or attach a specific app window when you want help with what's in front of you.",
};

function App() {
  const [messages, setMessages] = useState<Message[]>([starterMessage]);
  const [prompt, setPrompt] = useState("");
  const [settings, setSettings] = useState<ApexSettings | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [baseUrl, setBaseUrl] = useState("https://api.openai.com/v1");
  const [model, setModel] = useState("gpt-4o-mini");
  const [apiKey, setApiKey] = useState("");
  const [startAtLogin, setStartAtLogin] = useState(true);
  const [voiceWakeEnabled, setVoiceWakeEnabled] = useState(true);
  const [clearApiKey, setClearApiKey] = useState(false);
  const [image, setImage] = useState<string | null>(null);
  const [windowChoices, setWindowChoices] = useState<{ id: string; name: string }[]>([]);
  const [windowPickerOpen, setWindowPickerOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [voiceStatus, setVoiceStatus] = useState<ApexVoiceStatus>({ state: "disabled", message: "Preparing voice wake..." });
  const [voiceListening, setVoiceListening] = useState(false);
  const [voiceError, setVoiceError] = useState("");
  const [voiceRetry, setVoiceRetry] = useState(0);
  const conversationRef = useRef<HTMLDivElement>(null);
  const messagesRef = useRef<Message[]>([starterMessage]);
  const settingsRef = useRef<ApexSettings | null>(null);
  const busyRef = useRef(false);
  const awaitingVoiceCommandUntil = useRef(0);
  const lastVoiceRequestAt = useRef(0);

  useEffect(() => {
    let active = true;
    const unsubscribe = window.apex.onVoiceStatus((status) => {
      if (active) setVoiceStatus(status);
    });
    Promise.all([window.apex.getSettings(), window.apex.getVoiceStatus()])
      .then(([loaded, status]) => {
        if (!active) return;
        settingsRef.current = loaded;
        setSettings(loaded);
        setBaseUrl(loaded.baseUrl);
        setModel(loaded.model);
        setStartAtLogin(loaded.startAtLogin);
        setVoiceWakeEnabled(loaded.voiceWakeEnabled);
        setVoiceStatus(status);
      })
      .catch((cause: Error) => setError(cause.message));
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    conversationRef.current?.scrollTo({ top: conversationRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, busy]);

  async function sendMessage(content: string, attachedImage: string | null, automatic: boolean) {
    if (busyRef.current) {
      setPrompt(content);
      setNotice("Apex is finishing the current request. Your voice request is ready in the text box.");
      return;
    }
    const nextMessages = [...messagesRef.current.slice(-19), { role: "user" as const, content }];
    messagesRef.current = nextMessages;
    setMessages(nextMessages);
    setPrompt("");
    setBusy(true);
    busyRef.current = true;
    setError("");
    setNotice("");
    try {
      const answer = await window.apex.ask(nextMessages, attachedImage);
      const completedMessages = [...nextMessages, { role: "assistant" as const, content: answer }];
      messagesRef.current = completedMessages;
      setMessages(completedMessages);
    } catch (cause) {
      setError((cause as Error).message);
      const restoredMessages = nextMessages.slice(0, -1);
      messagesRef.current = restoredMessages;
      setMessages(restoredMessages);
      setPrompt(content);
      if (!automatic) setImage(attachedImage);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  async function handleVoiceTranscript(transcript: string) {
    const wakePhrase = /\bhey\s+apex\b/i.exec(transcript);
    let command = "";
    if (wakePhrase) {
      awaitingVoiceCommandUntil.current = Date.now() + 10_000;
      command = transcript.slice(wakePhrase.index + wakePhrase[0].length).replace(/^[\s,.:;!?-]+/, "").trim();
    } else if (Date.now() <= awaitingVoiceCommandUntil.current) {
      command = transcript.trim();
      awaitingVoiceCommandUntil.current = 0;
    }
    if (!wakePhrase && !command) return;

    await window.apex.showWindow();
    if (!command) {
      setNotice("I'm listening for your request. Speak now.");
      return;
    }
    if (Date.now() - lastVoiceRequestAt.current < 1800) return;
    lastVoiceRequestAt.current = Date.now();
    if (!settingsRef.current?.apiKeyConfigured) {
      setPrompt(command);
      setSettingsOpen(true);
      setNotice("Add your API key in Settings, then press Send to submit this request.");
      return;
    }
    await sendMessage(command, null, true);
  }

  useEffect(() => {
    if (!settings?.voiceWakeEnabled || voiceStatus.state !== "ready") {
      setVoiceListening(false);
      return;
    }
    let disposed = false;
    let mediaStream: MediaStream | undefined;
    let audioContext: AudioContext | undefined;
    let source: MediaStreamAudioSourceNode | undefined;
    let processor: ScriptProcessorNode | undefined;
    let recognizer: InstanceType<Awaited<ReturnType<typeof createVoskClient>>["KaldiRecognizer"]> | undefined;
    let voiceModel: Awaited<ReturnType<typeof createVoskClient>> | undefined;
    let modelUrl: string | undefined;

    async function startLocalVoice() {
      setVoiceError("");
      const bytes = await window.apex.getVoiceModel();
      modelUrl = URL.createObjectURL(new Blob([bytes], { type: "application/gzip" }));
      voiceModel = await createVoskClient({ modelUrl });
      if (disposed) return;
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          sampleRate: 16_000,
        },
        video: false,
      });
      if (disposed) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      mediaStream = stream;
      audioContext = new AudioContext({ sampleRate: 16_000 });
      await audioContext.resume();
      recognizer = new voiceModel.KaldiRecognizer(audioContext.sampleRate);
      recognizer.on("result", (message) => {
        if (message.event === "result" && !disposed && message.result.text) {
          void handleVoiceTranscript(message.result.text);
        }
      });
      source = audioContext.createMediaStreamSource(stream);
      processor = audioContext.createScriptProcessor(4096, 1, 1);
      processor.onaudioprocess = (event) => {
        if (!disposed && recognizer) {
          recognizer.acceptWaveformFloat(event.inputBuffer.getChannelData(0), event.inputBuffer.sampleRate);
        }
        event.outputBuffer.getChannelData(0).fill(0);
      };
      source.connect(processor);
      processor.connect(audioContext.destination);
      setVoiceListening(true);
    }

    void startLocalVoice().catch((cause: Error) => {
      if (!disposed) {
        setVoiceListening(false);
        setVoiceError(cause.message);
        setError(cause.message);
      }
    });

    return () => {
      disposed = true;
      setVoiceListening(false);
      processor?.disconnect();
      source?.disconnect();
      mediaStream?.getTracks().forEach((track) => track.stop());
      if (recognizer) recognizer.remove();
      voiceModel?.terminate();
      if (modelUrl) URL.revokeObjectURL(modelUrl);
      void audioContext?.close();
    };
  }, [settings?.voiceWakeEnabled, voiceStatus.state, voiceRetry]);

  async function attachScreen() {
    setError("");
    setNotice("");
    try {
      const choices = await window.apex.listWindows();
      if (choices.length === 0) throw new Error("No app windows are available to capture.");
      setWindowChoices(choices);
      setWindowPickerOpen(true);
    } catch (cause) {
      setError((cause as Error).message);
    }
  }

  async function chooseWindow(sourceId: string) {
    setError("");
    setNotice("");
    setWindowPickerOpen(false);
    try {
      const capture = await window.apex.captureWindow(sourceId);
      setImage(capture);
      setNotice("Only the selected app window was captured. It will be sent if you submit your next message.");
    } catch (cause) {
      setError((cause as Error).message);
    }
  }

  async function submitPrompt(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const content = prompt.trim();
    if (!content || busyRef.current) return;
    const attachedImage = image;
    setImage(null);
    await sendMessage(content, attachedImage, false);
  }

  async function savePreferences(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    try {
      const saved = await window.apex.saveSettings({
        baseUrl,
        model,
        startAtLogin,
        voiceWakeEnabled,
        apiKey,
        clearApiKey,
      });
      settingsRef.current = saved;
      setSettings(saved);
      setApiKey("");
      setClearApiKey(false);
      setNotice("Settings saved.");
      setSettingsOpen(false);
    } catch (cause) {
      setError((cause as Error).message);
    }
  }

  async function retryVoice() {
    setVoiceError("");
    setVoiceRetry((attempt) => attempt + 1);
    if (voiceStatus.state === "error") await window.apex.retryVoiceSetup();
  }

  const voiceLabel = voiceError
    ? "Voice wake needs attention"
    : voiceListening
      ? "Listening locally for Hey Apex"
      : voiceStatus.message;

  return (
    <main className="app-shell">
      <header className="topbar">
        <div className="brand">
          <div className="brand-mark" aria-hidden="true">A</div>
          <div>
            <h1>Apex AI</h1>
            <p>{voiceLabel}</p>
          </div>
        </div>
        <div className="top-actions">
          <button className="icon-button" onClick={() => setSettingsOpen((open) => !open)} aria-label="Settings" title="Settings">
            <span aria-hidden="true">⚙</span>
          </button>
          <button className="icon-button" onClick={() => void window.apex.hideWindow()} aria-label="Hide window" title="Hide window">
            <span aria-hidden="true">−</span>
          </button>
        </div>
      </header>

      {settingsOpen ? (
        <section className="settings-panel">
          <div className="section-heading">
            <div>
              <p className="eyebrow">PREFERENCES</p>
              <h2>Make Apex yours</h2>
            </div>
            <button className="text-button" onClick={() => setSettingsOpen(false)}>Back to chat</button>
          </div>
          <form onSubmit={savePreferences} className="settings-form">
            <label>
              API base URL
              <input value={baseUrl} onChange={(event) => setBaseUrl(event.target.value)} placeholder="https://api.openai.com/v1" required />
            </label>
            <label>
              Model
              <input value={model} onChange={(event) => setModel(event.target.value)} placeholder="gpt-4o-mini" required />
            </label>
            <label>
              API key
              <input
                type="password"
                value={apiKey}
                onChange={(event) => setApiKey(event.target.value)}
                placeholder={settings?.apiKeyConfigured ? "Saved securely — enter a new key to replace" : "Paste your provider API key"}
                autoComplete="new-password"
              />
            </label>
            <p className="field-note">
              {settings?.apiKeyConfigured ? "A key is saved in your operating system's secure storage." : "Your key is encrypted locally and sent only to the API URL above."}
            </p>
            {settings && !settings.secureStorageAvailable && (
              <p className="field-note warning">Secure key storage is unavailable. Set up your system keychain before adding a key.</p>
            )}
            {settings?.apiKeyConfigured && (
              <label className="check-row">
                <input type="checkbox" checked={clearApiKey} onChange={(event) => setClearApiKey(event.target.checked)} />
                Remove saved API key
              </label>
            )}
            <label className="check-row">
              <input type="checkbox" checked={startAtLogin} onChange={(event) => setStartAtLogin(event.target.checked)} />
              Start at login for the global hotkey
            </label>
            <label className="check-row">
              <input type="checkbox" checked={voiceWakeEnabled} onChange={(event) => setVoiceWakeEnabled(event.target.checked)} />
              Enable local “Hey Apex” voice wake
            </label>
            <p className="field-note">Voice wake uses an offline model (about 50 MB) and listens locally; audio is never sent. A spoken request is transcribed on-device and sent to your AI provider only after “Hey Apex.” The global hotkey opens Apex for text. Apex never monitors text typed in other apps.</p>
            {voiceStatus.state === "downloading" && <p className="field-note">{voiceStatus.message}</p>}
            {(voiceStatus.state === "error" || voiceError) && (
              <div className="voice-retry-row">
                <p className="field-note warning">{voiceError || voiceStatus.message}</p>
                <button className="text-button" type="button" onClick={() => void retryVoice()}>Retry</button>
              </div>
            )}
            <p className="field-note">Apex does not capture screens in the background. Each capture requires you to choose one specific app window. Press Ctrl/⌘ + Shift + Space to open Apex; quit with Ctrl/⌘ + Shift + Q.</p>
            <div className="settings-actions">
              <button className="secondary-button" type="button" onClick={() => void window.apex.quit()}>Quit Apex</button>
              <button className="primary-button" type="submit">Save settings</button>
            </div>
          </form>
        </section>
      ) : (
        <>
          {windowPickerOpen && (
            <div className="modal-backdrop" role="presentation">
              <section className="window-picker" role="dialog" aria-modal="true" aria-labelledby="window-picker-title">
                <div className="section-heading">
                  <div>
                    <p className="eyebrow">APP PERMISSION</p>
                    <h2 id="window-picker-title">Choose one app window</h2>
                  </div>
                  <button className="text-button" onClick={() => setWindowPickerOpen(false)}>Cancel</button>
                </div>
                <p className="field-note picker-note">Only the window you choose is captured. This permission applies to this capture only.</p>
                <div className="window-list">
                  {windowChoices.map((choice) => (
                    <button className="window-choice" key={choice.id} onClick={() => void chooseWindow(choice.id)}>
                      <span className="window-icon" aria-hidden="true">▣</span>
                      <span className="window-name">{choice.name || "Untitled app window"}</span>
                      <span className="window-arrow" aria-hidden="true">→</span>
                    </button>
                  ))}
                </div>
              </section>
            </div>
          )}
          <section className="conversation" ref={conversationRef} aria-live="polite">
            {messages.map((message, index) => (
              <article className={`message ${message.role}`} key={`${message.role}-${index}`}>
                {message.role === "assistant" && <div className="message-avatar" aria-hidden="true">A</div>}
                <p>{message.content}</p>
              </article>
            ))}
            {busy && (
              <div className="message assistant">
                <div className="message-avatar" aria-hidden="true">A</div>
                <p className="thinking"><span></span><span></span><span></span><span className="sr-only">Apex is thinking</span></p>
              </div>
            )}
          </section>
          <footer className="composer-wrap">
            {error && <div className="feedback error" role="alert">{error}</div>}
            {notice && <div className="feedback notice" role="status">{notice}</div>}
            {image && (
              <div className="attachment">
                <img src={image} alt="Captured app window preview" />
                <span>App window attached</span>
                <button className="text-button" onClick={() => setImage(null)}>Remove</button>
              </div>
            )}
            {!settings?.apiKeyConfigured && (
              <button className="setup-callout" onClick={() => setSettingsOpen(true)}>
                <span>Connect your AI provider to start chatting</span>
                <span aria-hidden="true">→</span>
              </button>
            )}
            <form className="composer" onSubmit={submitPrompt}>
              <textarea
                value={prompt}
                onChange={(event) => setPrompt(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey) {
                    event.preventDefault();
                    event.currentTarget.form?.requestSubmit();
                  }
                }}
                placeholder="Ask Apex anything..."
                aria-label="Your message"
                rows={2}
                maxLength={12000}
              />
              <div className="composer-actions">
                <button className="attach-button" type="button" onClick={() => void attachScreen()}>
                  <span aria-hidden="true">▧</span> Attach app window
                </button>
                <button className="send-button" type="submit" disabled={busy || !prompt.trim()} aria-label="Send message">
                  <span aria-hidden="true">↑</span>
                </button>
              </div>
            </form>
            <p className="privacy-note">Text sends when you press Send. Voice sends after the “Hey Apex” wake phrase. You choose each app window before capture.</p>
          </footer>
        </>
      )}
    </main>
  );
}

export default App;
