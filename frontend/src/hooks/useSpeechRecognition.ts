import { useCallback, useEffect, useRef, useState } from 'react';

interface RecognitionResultEvent {
  results: ArrayLike<ArrayLike<{ transcript: string }>>;
}

interface Recognition {
  lang: string;
  interimResults: boolean;
  onresult: ((event: RecognitionResultEvent) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type RecognitionConstructor = new () => Recognition;

interface SpeechHandlers {
  onChange: (text: string) => void;
  onFinish: (text: string) => void;
}

const UNSUPPORTED = 'This browser has no voice input. Use Chrome, Edge or Safari, or type instead.';
const INSECURE = 'Voice input needs a secure https address. Please type your question.';
const FAILED = 'Voice input failed. Please try again or type your question.';

const ERROR_MESSAGES: Record<string, string> = {
  'not-allowed': 'Microphone access is blocked. Allow it in your browser settings or type instead.',
  'service-not-allowed': UNSUPPORTED,
  'audio-capture': 'No microphone was found. Please type your question.',
  'no-speech': 'No speech was heard. Press the microphone and try again.',
  network: 'The voice service cannot be reached. Use Chrome or Edge with internet, or type instead.',
};

function findRecognition(): RecognitionConstructor | undefined {
  const scope = window as unknown as Record<string, RecognitionConstructor | undefined>;
  return scope.SpeechRecognition ?? scope.webkitSpeechRecognition;
}

export function useSpeechRecognition(handlers: SpeechHandlers) {
  const recognition = useRef<Recognition | null>(null);
  const latestHandlers = useRef(handlers);
  const [isListening, setIsListening] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    latestHandlers.current = handlers;
  });

  const cancel = useCallback(() => {
    const session = recognition.current;
    recognition.current = null;
    setIsListening(false);
    session?.abort();
  }, []);

  useEffect(() => cancel, [cancel]);

  const start = useCallback(() => {
    const RecognitionClass = findRecognition();
    if (!RecognitionClass || !window.isSecureContext) {
      setError(RecognitionClass ? INSECURE : UNSUPPORTED);
      return;
    }
    const session = new RecognitionClass();
    let transcript = '';
    session.lang = 'en-IN';
    session.interimResults = true;
    session.onresult = ({ results }) => {
      if (recognition.current !== session) return;
      transcript = Array.from(results, (result) => result[0].transcript).join(' ').trim();
      latestHandlers.current.onChange(transcript);
    };
    session.onerror = (event) => {
      if (recognition.current !== session || event.error === 'aborted') return;
      setError(ERROR_MESSAGES[event.error] ?? FAILED);
    };
    session.onend = () => {
      if (recognition.current !== session) return;
      recognition.current = null;
      setIsListening(false);
      if (transcript) latestHandlers.current.onFinish(transcript);
    };
    recognition.current = session;
    setError(null);
    try {
      session.start();
      setIsListening(true);
    } catch {
      recognition.current = null;
      setError(FAILED);
    }
  }, []);

  const stop = useCallback(() => recognition.current?.stop(), []);

  return { isListening, error, start, stop, cancel };
}
