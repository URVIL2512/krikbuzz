import { useCallback, useEffect, useRef, useState } from 'react';

const RESTART_DELAY_MS = 80;
const START_LIMIT_MS = 5000;
const LANGUAGES = ['en-IN', 'en-GB', 'en-US', 'en'];
const NO_SOUND = 'This browser could not read the answer aloud. Try Chrome or Edge.';

const synthesis = 'speechSynthesis' in window ? window.speechSynthesis : null;

function chooseVoice(): SpeechSynthesisVoice | null {
  const voices = synthesis?.getVoices() ?? [];
  for (const language of LANGUAGES) {
    const voice = voices.find(({ lang }) => lang.replace('_', '-').startsWith(language));
    if (voice) return voice;
  }
  return null;
}

export function useSpeechOutput() {
  const current = useRef<SpeechSynthesisUtterance | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const [speakingId, setSpeakingId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const stop = useCallback(() => {
    window.clearTimeout(timer.current);
    current.current = null;
    setSpeakingId(null);
    synthesis?.cancel();
  }, []);

  useEffect(() => {
    synthesis?.getVoices();
    return stop;
  }, [stop]);

  const speak = useCallback(
    (id: number, text: string) => {
      if (!synthesis) {
        setError(NO_SOUND);
        return;
      }
      const wasBusy = synthesis.speaking || synthesis.pending;
      stop();
      const utterance = new SpeechSynthesisUtterance(text);
      const voice = chooseVoice();
      utterance.voice = voice;
      utterance.lang = voice?.lang ?? 'en-IN';

      const finish = (message: string | null) => {
        if (current.current !== utterance) return;
        stop();
        setError(message);
      };
      utterance.onstart = () => window.clearTimeout(timer.current);
      utterance.onend = () => finish(null);
      utterance.onerror = () => finish(NO_SOUND);

      const begin = () => {
        synthesis.resume();
        synthesis.speak(utterance);
        timer.current = window.setTimeout(() => finish(NO_SOUND), START_LIMIT_MS);
      };
      current.current = utterance;
      setError(null);
      setSpeakingId(id);
      if (wasBusy) timer.current = window.setTimeout(begin, RESTART_DELAY_MS);
      else begin();
    },
    [stop],
  );

  return { speakingId, error, speak, stop };
}
