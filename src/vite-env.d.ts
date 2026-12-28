/// <reference types="vite/client" />

interface ApexSettings {
  baseUrl: string;
  model: string;
  startAtLogin: boolean;
  voiceWakeEnabled: boolean;
  apiKeyConfigured: boolean;
  secureStorageAvailable: boolean;
}

interface ApexVoiceStatus {
  state: "disabled" | "downloading" | "ready" | "error";
  message: string;
}

interface Window {
  apex: {
    getSettings: () => Promise<ApexSettings>;
    saveSettings: (settings: {
      baseUrl: string;
      model: string;
      startAtLogin: boolean;
      voiceWakeEnabled: boolean;
      apiKey?: string;
      clearApiKey?: boolean;
    }) => Promise<ApexSettings>;
    getVoiceStatus: () => Promise<ApexVoiceStatus>;
    getVoiceModel: () => Promise<ArrayBuffer>;
    retryVoiceSetup: () => Promise<void>;
    onVoiceStatus: (callback: (status: ApexVoiceStatus) => void) => () => void;
    listWindows: () => Promise<{ id: string; name: string }[]>;
    captureWindow: (sourceId: string) => Promise<string>;
    ask: (messages: { role: "user" | "assistant"; content: string }[], image: string | null) => Promise<string>;
    hideWindow: () => Promise<void>;
    showWindow: () => Promise<void>;
    quit: () => Promise<void>;
  };
}
