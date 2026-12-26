import type { ReactNode } from 'react';
import { AssistantPanel } from '../components/assistant/AssistantPanel';
import { ChatPanel } from '../components/chat/ChatPanel';
import { PredictionPanel } from '../components/predictions/PredictionPanel';
import { useMatchStore } from '../store/matchStore';

function FullHeightPanel({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section
      aria-label={label}
      className="mx-auto h-[calc(100dvh-var(--header-height)-var(--nav-height)-var(--panel-chrome)-env(safe-area-inset-top)-env(safe-area-inset-bottom))] min-h-64 short:min-h-44 max-w-2xl"
    >
      {children}
    </section>
  );
}

export function PredictPage() {
  const match = useMatchStore((state) => state.match);
  return (
    <section aria-label="Predictions" className="mx-auto max-w-2xl">
      {match && <PredictionPanel match={match} />}
    </section>
  );
}

export function ChatPage() {
  return (
    <FullHeightPanel label="Fan chat">
      <ChatPanel />
    </FullHeightPanel>
  );
}

export function AskPage() {
  return (
    <FullHeightPanel label="Ask the Match">
      <AssistantPanel />
    </FullHeightPanel>
  );
}
