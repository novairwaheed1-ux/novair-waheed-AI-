export interface VoiceCapabilities {
  sttSupported: boolean;
  ttsSupported: boolean;
  engineLabel: string;
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence: number;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionInstanceLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstanceLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

export function detectVoiceCapabilities(): VoiceCapabilities {
  const sttSupported = getSpeechRecognitionCtor() !== null;
  const ttsSupported = typeof window !== 'undefined' && 'speechSynthesis' in window;
  const isTauri = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

  return {
    sttSupported,
    ttsSupported,
    engineLabel: isTauri
      ? 'macOS WebKit Speech + Native Rust Audio Hook'
      : sttSupported || ttsSupported
        ? 'Web Speech API (Browser)'
        : 'Unavailable in current browser',
  };
}

export function listSpeechVoices(): SpeechSynthesisVoice[] {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return [];
  return window.speechSynthesis.getVoices();
}

export function speakText(
  text: string,
  opts?: { rate?: number; voiceName?: string; onStart?: () => void; onEnd?: () => void },
): boolean {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return false;
  }

  window.speechSynthesis.cancel();
  const clean = text
    .replace(/```[\s\S]*?```/g, ' Code block omitted. ')
    .replace(/[#*_`>]/g, '')
    .trim();
  if (!clean) return false;

  const utterance = new SpeechSynthesisUtterance(clean);
  utterance.rate = opts?.rate ?? 1.0;

  if (opts?.voiceName) {
    const match = window.speechSynthesis.getVoices().find((v) => v.name === opts.voiceName);
    if (match) utterance.voice = match;
  }

  utterance.onstart = () => opts?.onStart?.();
  utterance.onend = () => opts?.onEnd?.();
  utterance.onerror = () => opts?.onEnd?.();

  window.speechSynthesis.speak(utterance);
  return true;
}

export function stopSpeaking(): void {
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
}

export function createVoiceRecognizer(opts: {
  lang?: string;
  onTranscript: (text: string, isFinal: boolean) => void;
  onError: (message: string) => void;
  onEnd: () => void;
}): { start: () => void; stop: () => void } | null {
  const Ctor = getSpeechRecognitionCtor();
  if (!Ctor) return null;

  const recognition = new Ctor();
  recognition.lang = opts.lang || 'en-US';
  recognition.continuous = true;
  recognition.interimResults = true;

  recognition.onresult = (event) => {
    let combined = '';
    let hasFinal = false;
    for (let i = 0; i < event.results.length; i++) {
      const res = event.results[i];
      combined += res[0]?.transcript ?? '';
      if (res.isFinal) hasFinal = true;
    }
    opts.onTranscript(combined.trim(), hasFinal);
  };

  recognition.onerror = (ev) => {
    const msg =
      ev.error === 'not-allowed'
        ? 'Microphone permission denied. Allow microphone access in browser or macOS System Settings.'
        : ev.error === 'no-speech'
          ? 'No speech detected.'
          : `Speech recognition error: ${ev.error}`;
    opts.onError(msg);
  };

  recognition.onend = () => {
    opts.onEnd();
  };

  return {
    start: () => recognition.start(),
    stop: () => recognition.stop(),
  };
}
