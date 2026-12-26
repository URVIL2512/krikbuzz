import { ArrowDown, MessageCircle, SendHorizontal, SmilePlus } from 'lucide-react';
import {
  type FormEvent,
  type KeyboardEvent,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { ChatMessageView } from '../../../../shared/types';
import { ApiError, errorMessage } from '../../services/api';
import { useChatHistory, useSendMessage } from '../../services/queries';
import { useAuthStore } from '../../store/authStore';
import { useMatchStore } from '../../store/matchStore';
import { useUiStore } from '../../store/uiStore';
import { clockTime, cx } from '../../utils/format';
import { Button, IconButton } from '../ui/Button';
import { Avatar, EmptyState, ErrorState, SkeletonRows } from '../ui/Feedback';

const MAX_LENGTH = 280;
const NEAR_BOTTOM_PX = 80;
const EMOJIS = ['🏏', '🔥', '👏', '😮', '😂', '🎉', '💪', '🙏', '❤️', '🇮🇳', '🇦🇺', '🎯'];

function MessageRow({ message, isMine }: { message: ChatMessageView; isMine: boolean }) {
  return (
    <li className={cx('flex gap-2.5 py-1.5', isMine && 'flex-row-reverse')}>
      <Avatar name={message.userName} className="size-8 text-[0.6875rem]" />
      <div
        className={cx(
          'max-w-[82%] min-w-0 rounded-2xl px-3.5 py-2',
          isMine ? 'rounded-tr-md bg-accent/15' : 'rounded-tl-md bg-raised',
        )}
      >
        <p className="flex flex-wrap items-baseline gap-x-2 text-sm">
          <span className={cx('font-bold', isMine && 'text-accent')}>{message.userName}</span>
          <time dateTime={message.createdAt} className="text-xs text-muted">
            {clockTime(message.createdAt)}
          </time>
        </p>
        <p className="text-[0.9375rem] leading-6 whitespace-pre-wrap">{message.text}</p>
      </div>
    </li>
  );
}

function useStickyScroll(lastId: string | undefined, firstId: string | undefined) {
  const list = useRef<HTMLDivElement>(null);
  const isAtBottom = useRef(true);
  const previousHeight = useRef(0);
  const [hasNewMessages, setHasNewMessages] = useState(false);

  useLayoutEffect(() => {
    const element = list.current;
    if (!element) return;
    if (isAtBottom.current) element.scrollTop = element.scrollHeight;
    else setHasNewMessages(true);
  }, [lastId]);

  useLayoutEffect(() => {
    const element = list.current;
    if (!element) return;
    if (!isAtBottom.current) element.scrollTop += element.scrollHeight - previousHeight.current;
  }, [firstId]);

  useLayoutEffect(() => {
    previousHeight.current = list.current?.scrollHeight ?? 0;
  });

  const handleScroll = () => {
    const element = list.current!;
    const distance = element.scrollHeight - element.scrollTop - element.clientHeight;
    isAtBottom.current = distance < NEAR_BOTTOM_PX;
    if (isAtBottom.current) setHasNewMessages(false);
  };
  const scrollToBottom = () => {
    list.current?.scrollTo({ top: list.current.scrollHeight });
    setHasNewMessages(false);
  };
  return { list, handleScroll, scrollToBottom, hasNewMessages };
}

function Composer({ onSent }: { onSent: () => void }) {
  const { user, openDialog } = useAuthStore();
  const isOffline = useMatchStore((state) => state.connection === 'offline');
  const sendMessage = useSendMessage();
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);
  const [isEmojiOpen, setIsEmojiOpen] = useState(false);
  const input = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown(cooldown - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  if (!user) {
    return (
      <Button className="w-full" onClick={() => openDialog('login')}>
        Log in to join the chat
      </Button>
    );
  }

  async function submit(event?: FormEvent) {
    event?.preventDefault();
    const message = text.trim();
    if (!message || sendMessage.isPending || cooldown > 0) return;
    setError(null);
    setIsEmojiOpen(false);
    try {
      await sendMessage.mutateAsync(message);
      setText('');
      onSent();
    } catch (sendError) {
      setError(errorMessage(sendError));
      if (sendError instanceof ApiError && sendError.status === 429) {
        setCooldown(sendError.retryAfterSeconds ?? 5);
      }
    } finally {
      input.current?.focus();
    }
  }

  function handleKeyDown(event: KeyboardEvent) {
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    submit();
  }

  function addEmoji(emoji: string) {
    setText((current) => (current + emoji).slice(0, MAX_LENGTH));
    input.current?.focus();
  }

  return (
    <form onSubmit={submit}>
      {isEmojiOpen && (
        <div className="mb-2 grid grid-cols-6 gap-1 rounded-lg border border-line bg-raised p-1.5">
          {EMOJIS.map((emoji) => (
            <button
              key={emoji}
              type="button"
              aria-label={`Add ${emoji}`}
              onClick={() => addEmoji(emoji)}
              className="flex h-11 items-center justify-center rounded-md text-xl hover:bg-surface"
            >
              {emoji}
            </button>
          ))}
        </div>
      )}
      <div className="flex items-end gap-1 rounded-xl border border-line bg-bg p-1 focus-within:border-accent">
        <IconButton
          label="Add an emoji"
          aria-expanded={isEmojiOpen}
          onClick={() => setIsEmojiOpen(!isEmojiOpen)}
        >
          <SmilePlus aria-hidden className="size-5" />
        </IconButton>
        <textarea
          ref={input}
          rows={1}
          value={text}
          maxLength={MAX_LENGTH}
          aria-label="Message"
          placeholder="Say something about the match"
          onChange={(event) => setText(event.target.value)}
          onKeyDown={handleKeyDown}
          className="field-sizing-content max-h-28 min-h-11 flex-1 resize-none bg-transparent py-2.5 text-base outline-none placeholder:text-muted"
        />
        <Button
          type="submit"
          aria-label="Send message"
          isIconOnly
          isLoading={sendMessage.isPending}
          disabled={!text.trim() || cooldown > 0 || isOffline}
        >
          {!sendMessage.isPending && <SendHorizontal aria-hidden className="size-5" />}
        </Button>
      </div>
      <div className="mt-1.5 flex min-h-5 justify-between gap-3 text-xs">
        <p role="alert" className="font-semibold text-wicket">
          {error}
        </p>
        <p className={cx('shrink-0', text.length > MAX_LENGTH - 30 ? 'text-highlight' : 'text-muted')}>
          {cooldown > 0 ? `Wait ${cooldown}s` : `${text.length}/${MAX_LENGTH}`}
        </p>
      </div>
    </form>
  );
}

export function ChatPanel() {
  const userId = useAuthStore((state) => state.user?.id);
  const { unreadChat, setUnreadChat } = useUiStore();
  const { data, isPending, error, refetch, hasNextPage, fetchNextPage, isFetchingNextPage } =
    useChatHistory();
  const messages = useMemo(
    () => (data ? [...data.pages].reverse().flatMap((page) => page.messages) : []),
    [data],
  );
  const { list, handleScroll, scrollToBottom, hasNewMessages } = useStickyScroll(
    messages.at(-1)?.id,
    messages[0]?.id,
  );

  useEffect(() => {
    if (unreadChat > 0) setUnreadChat(() => 0);
  }, [unreadChat, setUnreadChat]);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="relative min-h-0 flex-1">
        <div
          ref={list}
          onScroll={handleScroll}
          role="log"
          aria-label="Fan chat messages"
          tabIndex={0}
          className="h-full overflow-y-auto overscroll-contain pr-1"
        >
          {isPending && <SkeletonRows />}
          {error && <ErrorState message={errorMessage(error)} onRetry={refetch} />}
          {data && messages.length === 0 && (
            <EmptyState
              icon={<MessageCircle />}
              title="Start the conversation"
              text="Be the first fan to share a thought about this match."
            />
          )}
          {hasNextPage && (
            <div className="flex justify-center py-2">
              <Button variant="ghost" isLoading={isFetchingNextPage} onClick={() => fetchNextPage()}>
                Load earlier messages
              </Button>
            </div>
          )}
          <ul>
            {messages.map((message) => (
              <MessageRow key={message.id} message={message} isMine={message.userId === userId} />
            ))}
          </ul>
        </div>
        {hasNewMessages && (
          <button
            type="button"
            onClick={scrollToBottom}
            className="absolute bottom-2 left-1/2 flex h-10 -translate-x-1/2 items-center gap-2 rounded-full bg-accent px-4 text-sm font-bold whitespace-nowrap text-on-accent shadow-lg"
          >
            <ArrowDown aria-hidden className="size-4" />
            New messages
          </button>
        )}
      </div>
      <div className="pt-3">
        <Composer onSent={() => requestAnimationFrame(scrollToBottom)} />
      </div>
    </div>
  );
}
