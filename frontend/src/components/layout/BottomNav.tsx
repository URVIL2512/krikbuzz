import { Activity, MessageCircle, Sparkles, Table2, Target } from 'lucide-react';
import { NavLink } from 'react-router';
import { useUiStore } from '../../store/uiStore';
import { cx } from '../../utils/format';

const ITEMS = [
  { to: '/', label: 'Live', Icon: Activity },
  { to: '/scorecard', label: 'Scorecard', Icon: Table2 },
  { to: '/predict', label: 'Predict', Icon: Target },
  { to: '/chat', label: 'Chat', Icon: MessageCircle },
  { to: '/ask', label: 'Ask AI', Icon: Sparkles },
];

export function BottomNav() {
  const unreadChat = useUiStore((state) => state.unreadChat);
  return (
    <nav
      aria-label="Match sections"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface px-[env(safe-area-inset-left)] pb-[env(safe-area-inset-bottom)] lg:hidden"
    >
      <div className="mx-auto grid h-(--nav-height) max-w-xl grid-cols-5 short:max-w-3xl">
        {ITEMS.map(({ to, label, Icon }) => (
          <NavLink
            key={to}
            to={to}
            end
            className={({ isActive }) =>
              cx(
                'flex flex-col items-center justify-center gap-1 text-[0.6875rem] font-bold -outline-offset-4 short:flex-row short:gap-2 short:text-xs',
                isActive ? 'text-accent' : 'text-muted',
              )
            }
          >
            <span className="relative">
              <Icon aria-hidden className="size-5" />
              {to === '/chat' && unreadChat > 0 && (
                <span className="absolute -top-0.5 -right-1.5 size-2.5 rounded-full bg-highlight">
                  <span className="sr-only">New messages</span>
                </span>
              )}
            </span>
            {label}
          </NavLink>
        ))}
      </div>
    </nav>
  );
}
