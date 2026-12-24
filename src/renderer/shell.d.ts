import type {
  TBridgeStatus,
  TUpdateStatus,
  TCaptureSource,
  TPickerResult,
  TServerEntry,
  TServerInput,
  TSettings,
  TTestResult,
  TOverlayState,
  TImported
} from '../shared/types';


declare global {
  interface Window {
    shell: {
      platform: string;
      version: string;
      storeUpdates: boolean;
      wayland: boolean;
      lang: 'en' | 'de' | 'pl';
      /** the lcd look or the water look, as the page started; onLook for changes */
      look: 'lcd' | 'water' | 'retro' | 'sky' | 'xmas' | 'wanted';
      onLook: (cb: (look: 'lcd' | 'water' | 'retro' | 'sky' | 'xmas' | 'wanted') => void) => void;
      /** one of the pictures of the Wanted theme's wall */
      wanted: (name: string) => Promise<Uint8Array<ArrayBuffer>>;
      getSettings: () => Promise<TSettings & { secureStorage: boolean; spellcheckAtStart: boolean }>;
      saveSettings: (patch: Partial<TSettings>) => Promise<TSettings>;
      listServers: () => Promise<TServerEntry[]>;
      saveServer: (input: TServerInput) => Promise<{ server: TServerEntry; test: TTestResult }>;
      removeServer: (id: string) => Promise<void>;
      connect: (id: string) => Promise<void>;
      bridgeStatus: () => Promise<TBridgeStatus>;
      screenAudioInfo: () => Promise<{ ok: boolean; text: string }>;
      openWebsite: () => Promise<void>;
      linksOwned: () => Promise<boolean | null>;
      setLinksOwned: (on: boolean) => Promise<boolean | null>;
      shareCode: (ids: string[] | null, withPasswords: boolean, invite?: string) => Promise<string>;
      importText: (text: string) => Promise<TImported>;
      getAutoStart: () => Promise<{ supported: boolean; enabled: boolean }>;
      setAutoStart: (enabled: boolean) => Promise<boolean>;
      updateStatus: () => Promise<TUpdateStatus>;
      installUpdate: () => Promise<void>;
      openReleasePage: () => Promise<void>;
      diagnostics: () => Promise<string>;
      onUpdateStatus: (cb: (s: TUpdateStatus) => void) => void;
      onPickerSources: (cb: (sources: TCaptureSource[], lastName: string | null, sound: import('../shared/types').TPickerSound | null) => void) => void;
      promptAnswer: (answer: boolean) => void;
      /** what this end of the bar needs, in window px */
      barAction: (
        action: 'settings' | 'zoom-in' | 'zoom-out' | 'zoom-reset' | 'menu' | 'minimize' | 'maximize' | 'close' | 'popout' | 'tab' | 'tab-close' | 'tab-move' | 'tab-menu' | 'add' | 'overflow',
        at?: { x: number; y: number },
        arg?: string | string[]
      ) => void;
      /** the server window's focus (the bar never holds the keyboard itself for long) */
      windowFocused: () => boolean;
      onBarState: (cb: (state: import('../shared/types').TBarState) => void) => void;
      /** each logo once (a data url), apart from the state */
      onBarLogos: (cb: (logos: { id: string; logo: string }[]) => void) => void;
      pickerChoose: (result: TPickerResult) => void;
      onOverlayState: (cb: (state: TOverlayState) => void) => void;
      overlayHeight: (h: number) => void;
      editCustomCss: () => Promise<string>;
      overlayDone: () => void;
      positionOverlay: () => Promise<void>;
    };
  }
}

export {};
