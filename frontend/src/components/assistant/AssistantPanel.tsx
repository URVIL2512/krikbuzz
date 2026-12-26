import { Mic, SendHorizontal, Sparkles, Square, Trash2, Volume2, VolumeX } from 'lucide-react';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { useSpeechOutput } from '../../hooks/useSpeechOutput';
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

interface EntryProps {
  entry: AssistantEntry;
  isSpeaking: boolean;
  onRetry: () => void;
  onListen: () => void;
}

function Entry({ entry, isSpeaking, onRetry, onListen }: EntryProps) {
  const ListenIcon = isSpeaking ? Square : Volume2;
  return (
    <li className="space-y-2">
      <p className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-md bg-accent/15 px-4 py-2.5 text-[0.9375rem]">
        {entry.question}
      </p>
      <div className="flex max-w-[92%] gap-3">
        <Sparkles aria-hidden className="mt-1 size-5 shrink-0 text-accent" />
        <div className="min-w-0 text-[0.9375rem] leading-6">
          {entry.answer && (
            <>
              <p>{entry.answer}</p>
              <button
                type="button"
                onClick={onListen}
                className={cx(
                  '-ml-2 mt-0.5 inline-flex min-h-10 items-center gap-2 rounded-lg px-2 text-xs font-bold transition hover:bg-raised',
                  isSpeaking ? 'text-accent' : 'text-muted hover:text-text',
                )}
              >
                <ListenIcon aria-hidden className={cx('size-4', isSpeaking && 'live-dot fill-current')} />
                {isSpeaking ? 'Stop' : 'Listen'}
              </button>
            </>
          )}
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
  const { entries, readsAloud, setReadsAloud, ask, retry, clear } = useAssistantStore();
  const [question, setQuestion] = useState('');
  const list = useRef<HTMLDivElement>(null);
  const speech = useSpeechOutput();
  const voice = useSpeechRecognition({
    onChange: setQuestion,
    onFinish: (text) => submit(text, true),
  });
  const isWaiting = entries.some((entry) => !entry.answer && !entry.error);

  useEffect(() => {
    if (entries.length > 0) list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [entries]);

  async function submit(text: string, isSpoken = false) {
    const trimmed = text.trim();
    if (trimmed.length < 2 || isWaiting) return;
    voice.cancel();
    speech.stop();
    setQuestion('');
    const result = await ask(trimmed);
    if (result && (isSpoken || useAssistantStore.getState().readsAloud)) {
      speech.speak(result.id, result.answer);
    }
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    submit(question);
  }

  function toggleReading() {
    setReadsAloud(!readsAloud);
    const latest = entries.findLast((entry) => entry.answer);
    if (readsAloud) speech.stop();
    else if (latest?.answer) speech.speak(latest.id, latest.answer);
  }

  function toggleListen({ id, answer }: AssistantEntry) {
    if (speech.speakingId === id) speech.stop();
    else if (answer) speech.speak(id, answer);
  }

  function toggleMicrophone() {
    if (voice.isListening) {
      voice.stop();
      return;
    }
    speech.stop();
    setQuestion('');
    voice.start();
  }

  function clearConversation() {
    speech.stop();
    clear();
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-xl font-extrabold">Ask the Match</h2>
        <div className="flex">
          <Button
            variant="ghost"
            aria-pressed={readsAloud}
            onClick={toggleReading}
            className={cx('px-3', readsAloud && 'text-accent')}
          >
            {readsAloud ? (
              <Volume2 aria-hidden className="size-5" />
            ) : (
              <VolumeX aria-hidden className="size-5" />
            )}
            Read aloud
          </Button>
          {entries.length > 0 && (
            <IconButton label="Clear conversation" onClick={clearConversation}>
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
              <Entry key={entry.id} entry={entry} isSpeaking={speech.speakingId === entry.id} onRetry={() => retry(entry.id)} onListen={() => toggleListen(entry)} />
            ))}
          </ul>
        )}
      </div>

      <form onSubmit={handleSubmit} className="pt-2">
        {entries.length > 0 && (
          <div className="no-scrollbar mb-2 flex gap-2 overflow-x-auto">
            {SUGGESTIONS.map((suggestion) => (
              <button
                key={suggestion}
                type="button"
                disabled={isWaiting}
                onClick={() => submit(suggestion)}
                className="min-h-10 shrink-0 rounded-full border border-line px-3.5 text-xs font-semibold text-muted transition enabled:hover:border-accent enabled:hover:text-text disabled:opacity-50"
              >
                {suggestion}
              </button>
            ))}
          </div>
        )}
        <div className="flex items-center gap-1 rounded-xl border border-line bg-bg p-1 focus-within:border-accent">
          <IconButton
            label={voice.isListening ? 'Stop listening' : 'Ask with your voice'}
            onClick={toggleMicrophone}
            disabled={isWaiting}
            className={cx(
              voice.isListening
                ? 'live-dot bg-wicket-solid text-white hover:bg-wicket-solid hover:text-white'
                : 'text-accent',
            )}
          >
            {voice.isListening ? (
              <Square aria-hidden className="size-4 fill-current" />
            ) : (
              <Mic aria-hidden className="size-5" />
            )}
          </IconButton>
          <input
            value={question}
            maxLength={300}
            aria-label="Your question"
            placeholder={voice.isListening ? 'Listening, speak now' : 'Type or tap the mic'}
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
          {voice.error ??
            speech.error ??
            (voice.isListening ? 'Your question is sent when you stop speaking.' : '')}
        </p>
      </form>
    </div>
  );
}
