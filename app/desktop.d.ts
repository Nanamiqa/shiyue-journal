type DesktopModelCapability = "vision" | "planner";

type DesktopModelSettings = {
  vision: { endpoint: string; model: string; hasKey: boolean };
  planner: { endpoint: string; model: string; hasKey: boolean };
  encryptionAvailable: boolean;
};

type DesktopModelResult = {
  ok: boolean;
  code?: string;
  message?: string;
  analyses?: unknown[];
  plan?: unknown;
  usage?: unknown;
};

type DesktopSystemStatus = {
  version: string;
  dataPath: string;
  storage: { usage: number; quota: number; databasePath: string };
  offlineCutoutModel: { available: boolean; bytes: number };
  automaticBackupCount: number;
};

type DeletedItem = {id: number; kind: "book" | "material" | "library"; label: string; removed: number};

interface Window {
  shiyueDesktop?: {
    platform: string;
    storage: {
      get: <T = unknown>(key: string) => Promise<T | null>;
      set: (key: string, value: unknown) => Promise<void>;
      saveAll: (snapshot: unknown) => Promise<void>;
      onClose: (callback: (() => Promise<boolean>) | null) => void;
      listTrash: () => Promise<DeletedItem[]>;
      recover: (id: number) => Promise<void>;
      stats: () => Promise<{ usage: number; quota: number; databasePath: string }>;
    };
    models: {
      getSettings: () => Promise<DesktopModelSettings>;
      saveSettings: (settings: {
        vision: { endpoint: string; model: string; apiKey?: string; clearKey?: boolean };
        planner: { endpoint: string; model: string; apiKey?: string; clearKey?: boolean };
      }) => Promise<{ ok: boolean; message?: string; settings?: DesktopModelSettings }>;
      test: (capability: DesktopModelCapability) => Promise<DesktopModelResult>;
      vision: (request: unknown) => Promise<DesktopModelResult>;
      plan: (request: unknown) => Promise<DesktopModelResult>;
    };
    system: {
      openDataDirectory: () => Promise<{ ok: boolean; message?: string }>;
      getStatus: () => Promise<DesktopSystemStatus>;
    };
    export: {
      savePng: (payload: { dataUrl: string; name: string }) => Promise<{ canceled: boolean }>;
      savePdf: (payload: { dataUrl: string; name: string }) => Promise<{ canceled: boolean }>;
    };
    backup: {
      save: (value: unknown) => Promise<{ canceled: boolean }>;
      restore: (value: unknown) => Promise<void>;
      load: () => Promise<{ canceled: boolean; value?: unknown }>;
      saveAutomatic: (value: unknown) => Promise<{ ok: boolean; created: boolean }>;
    };
  };
}
