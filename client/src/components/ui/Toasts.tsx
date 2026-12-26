import { CircleAlert, CircleCheck, Info, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useUiStore } from '../../store/uiStore';

const ICONS = {
  success: <CircleCheck aria-hidden className="size-5 shrink-0 text-accent" />,
  error: <CircleAlert aria-hidden className="size-5 shrink-0 text-wicket" />,
  info: <Info aria-hidden className="size-5 shrink-0 text-four" />,
};

export function Toasts() {
  const toasts = useUiStore((state) => state.toasts);
  const dismissToast = useUiStore((state) => state.dismissToast);
  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-3 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-[60] flex flex-col items-center gap-2 lg:right-6 lg:bottom-6 lg:left-auto lg:items-end"
    >
      <AnimatePresence>
        {toasts.map((toast) => (
          <motion.div
            key={toast.id}
            layout
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            className="pointer-events-auto flex w-full max-w-sm items-center gap-3 rounded-lg border border-line bg-raised py-1 pr-1 pl-4 text-sm font-semibold shadow-xl"
          >
            {ICONS[toast.tone]}
            <span className="flex-1 py-2">{toast.text}</span>
            <button
              type="button"
              aria-label="Dismiss"
              onClick={() => dismissToast(toast.id)}
              className="flex size-10 items-center justify-center rounded-md text-muted hover:text-text"
            >
              <X aria-hidden className="size-4" />
            </button>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
