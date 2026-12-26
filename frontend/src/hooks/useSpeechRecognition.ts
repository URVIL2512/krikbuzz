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

function findRecognition(): RecognitionConstructor | undefined {
  const scope = window as unknown as Record<string, RecognitionConstructor | undefined>;
  return scope.SpeechRecognition ?? scope.webkitSpeechRecognition;
}

const ERROR_MESSAGES: Record<string, string> = {
  'not-allowed': 'Microphone access is blocked. Allow it in your browser settings or type instead.',
  'service-not-allowed': 'Voice input is blocked in this browser. Please type your question.',
  'audio-capture': 'No microphone was found. Please type your question.',
  'no-speech': 'No speech was heard. Try again or type your question.',
  network: 'Voice input needs a connection. Please type your question.',
};

export function useSpeechRecognition(onText: (text: string) => void) {
  const recognition = useRef<Recognition | null>(null);
  const [isListening, setIsListening] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => () => recognition.current?.abort(), []);

  const start = useCallback(() => {
    const RecognitionClass = findRecognition();
    if (!RecognitionClass) return;
    const session = new RecognitionClass();
    session.lang = 'en-IN';
    session.interimResults = true;
    session.onresult = ({ results }) => {
      onText(Array.from(results, (result) => result[0].transcript).join(' ').trim());
    };
    session.onerror = (event) => {
      if (event.error === 'aborted') return;
      setError(ERROR_MESSAGES[event.error] ?? 'Voice input failed. Please type your question.');
    };
    session.onend = () => setIsListening(false);
    recognition.current = session;
    setError(null);
    setIsListening(true);
    session.start();
  }, [onText]);

  const stop = useCallback(() => recognition.current?.stop(), []);

  return { isSupported: findRecognition() !== undefined, isListening, error, start, stop };
}
