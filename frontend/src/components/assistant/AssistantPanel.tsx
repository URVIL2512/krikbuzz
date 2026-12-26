import { Mic, SendHorizontal, Sparkles, Square, Trash2, Volume2, VolumeX } from 'lucide-react';
import { type FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { useSpeechRecognition } from '../../hooks/useSpeechRecognition';
import { type AssistantEntry, useAssistantStore } from '../../store/assistantStore';
import { cx } from '../../utils/format';
import { Button, IconButton } from '../ui/Button';

const SUGGESTIONS = [
  'Who is the top scorer?',
  'What is the current partnership?',
  'What happened in the last six deliveries?',
  'Who is the most economical bowler?',
  'How many runs are required to win?',
  'Summarize the current innings.',
];

const canSpeak = 'speechSynthesis' in window;

function speak(text: string): void {
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = 'en-IN';
  window.speechSynthesis.speak(utterance);
}

function TypingDots() {
  return (
    <span role="status" aria-label="Finding the answer" className="flex h-6 items-center gap-1.5">
      {[0, 1, 2].map((index) => (
        <span
          key={index}
          className="live-dot size-2 rounded-full bg-accent"
          style={{ animationDelay: `${index * 0.2}s` }}
        />
      ))}
    </span>
  );
}

function Entry({ entry, onRetry }: { entry: AssistantEntry; onRetry: () => void }) {
  return (
    <li className="space-y-2">
      <p className="ml-auto w-fit max-w-[85%] rounded-xl rounded-br-sm bg-raised px-4 py-2.5 text-[0.9375rem]">
        {entry.question}
      </p>
      <div className="flex max-w-[92%] gap-3">
        <Sparkles aria-hidden className="mt-1 size-5 shrink-0 text-accent" />
        <div className="min-w-0 text-[0.9375rem] leading-6">
          {entry.answer && <p>{entry.answer}</p>}
          {!entry.answer && !entry.error && <TypingDots />}
          {entry.error && (
            <div>
              <p className="text-wicket">{entry.error}</p>
              <Button variant="secondary" className="mt-2" onClick={onRetry}>
                Try again
              </Button>
            </div>
          )}
        </div>
      </div>
    </li>
  );
}

export function AssistantPanel() {
  const { entries, ask, retry, clear } = useAssistantStore();
  const [question, setQuestion] = useState('');
  const [readsAloud, setReadsAloud] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const handleSpeech = useCallback((text: string) => setQuestion(text), []);
  const voice = useSpeechRecognition(handleSpeech);
  const isWaiting = entries.some((entry) => !entry.answer && !entry.error);

  useEffect(() => {
    if (entries.length > 0) list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [entries]);

  useEffect(() => () => window.speechSynthesis?.cancel(), []);

  async function submit(text: string) {
    const trimmed = text.trim();
    if (trimmed.length < 2 || isWaiting) return;
    voice.stop();
    setQuestion('');
    const answer = await ask(trimmed);
    if (answer && readsAloud) speak(answer);
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    submit(question);
  }

  function toggleReading() {
    if (readsAloud) window.speechSynthesis.cancel();
    setReadsAloud(!readsAloud);
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-xl font-extrabold">Ask the Match</h2>
        <div className="flex">
          {canSpeak && (
            <IconButton
              label={readsAloud ? 'Stop reading answers aloud' : 'Read answers aloud'}
              aria-pressed={readsAloud}
              onClick={toggleReading}
            >
              {readsAloud ? (
                <Volume2 aria-hidden className="size-5 text-accent" />
              ) : (
                <VolumeX aria-hidden className="size-5" />
              )}
            </IconButton>
          )}
          {entries.length > 0 && (
            <IconButton label="Clear conversation" onClick={clear}>
              <Trash2 aria-hidden className="size-5" />
            </IconButton>
          )}
        </div>
      </div>

      <div
        ref={list}
        role="log"
        aria-label="Conversation"
        tabIndex={0}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain py-3"
      >
        {entries.length === 0 ? (
          <div>
            <p className="mb-4 text-sm leading-6 text-muted">
              Ask about scores, players, overs or the chase. Every number comes from the stored
              match data.
            </p>
            <div className="flex flex-wrap gap-2">
              {SUGGESTIONS.map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  onClick={() => submit(suggestion)}
                  className="min-h-11 rounded-lg border border-line bg-raised px-3.5 py-2 text-left text-sm font-semibold transition hover:border-accent"
                >
                  {suggestion}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <ul className="space-y-5">
            {entries.map((entry) => (
              <Entry key={entry.id} entry={entry} onRetry={() => retry(entry.id)} />
            ))}
          </ul>
        )}
      </div>

      <form onSubmit={handleSubmit} className="pt-3">
        <div className="flex items-center gap-1 rounded-xl border border-line bg-bg p-1 focus-within:border-accent">
          {voice.isSupported && (
            <IconButton
              label={voice.isListening ? 'Stop listening' : 'Ask with your voice'}
              onClick={voice.isListening ? voice.stop : voice.start}
              className={cx(voice.isListening && 'bg-wicket-solid text-white hover:bg-wicket-solid hover:text-white')}
            >
              {voice.isListening ? (
                <Square aria-hidden className="size-4 fill-current" />
              ) : (
                <Mic aria-hidden className="size-5" />
              )}
            </IconButton>
          )}
          <input
            value={question}
            maxLength={300}
            aria-label="Your question"
            placeholder={voice.isListening ? 'Listening' : 'Ask about this match'}
            onChange={(event) => setQuestion(event.target.value)}
            className="h-11 min-w-0 flex-1 bg-transparent px-2 text-base outline-none placeholder:text-muted"
          />
          <Button
            type="submit"
            aria-label="Ask"
            isIconOnly
            disabled={question.trim().length < 2 || isWaiting}
          >
            <SendHorizontal aria-hidden className="size-5" />
          </Button>
        </div>
        <p role="status" className="mt-1.5 min-h-5 text-xs font-semibold text-highlight">
          {voice.error ?? (voice.isListening ? 'Listening. You can edit the text before asking.' : '')}
        </p>
      </form>
    </div>
  );
}
