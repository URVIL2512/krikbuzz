import { Bell, BellRing, LogOut, Moon, Sun, Trophy, UserRound } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, NavLink } from 'react-router';
import { errorMessage } from '../../services/api';
import { useAuthStore } from '../../store/authStore';
import { useUiStore } from '../../store/uiStore';
import { cx } from '../../utils/format';
import { Logo } from '../ui/Brand';
import { Button, IconButton } from '../ui/Button';
import { Avatar } from '../ui/Feedback';
import { ConnectionBadge } from './ConnectionStatus';
import { NotificationDialog, usePushStatus } from './NotificationDialog';

const LINKS = [
  { to: '/', label: 'Live match' },
  { to: '/scorecard', label: 'Scorecard' },
  { to: '/leaderboard', label: 'Leaderboard' },
];

function ProfileMenu() {
  const { user, logout } = useAuthStore();
  const showToast = useUiStore((state) => state.showToast);
  const [isOpen, setIsOpen] = useState(false);
  const container = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const closeOutside = (event: PointerEvent) => {
      if (!container.current?.contains(event.target as Node)) setIsOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => event.key === 'Escape' && setIsOpen(false);
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [isOpen]);

  if (!user) return null;

  async function handleLogout() {
    try {
      await logout();
      showToast('You are logged out', 'success');
    } catch (error) {
      showToast(errorMessage(error), 'error');
    }
  }

  return (
    <div ref={container} className="relative">
      <button
        type="button"
        aria-label="Your account"
        aria-expanded={isOpen}
        onClick={() => setIsOpen(!isOpen)}
        className="flex size-11 items-center justify-center rounded-lg hover:bg-raised"
      >
        <Avatar name={user.name} className="size-9 text-xs" />
      </button>
      {isOpen && (
        <div className="absolute right-0 z-40 mt-2 w-64 rounded-xl border border-line bg-surface p-2 shadow-2xl">
          <div className="border-b border-line px-3 pt-2 pb-3">
            <p className="font-bold">{user.name}</p>
            <p className="truncate text-sm text-muted">{user.email}</p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="mt-1 flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-sm font-bold hover:bg-raised"
          >
            <LogOut aria-hidden className="size-4" />
            Log out
          </button>
        </div>
      )}
    </div>
  );
}

export function Header() {
  const { user, isReady, openDialog } = useAuthStore();
  const { theme, toggleTheme } = useUiStore();
  const [isNotificationOpen, setIsNotificationOpen] = useState(false);
  const { status, setStatus } = usePushStatus();

  return (
    <header className="sticky top-0 z-40 border-b border-line bg-bg short:relative pt-[env(safe-area-inset-top)]">
      <div className="mx-auto flex h-(--header-height) max-w-[88rem] items-center gap-1 px-2 xs:px-3 sm:px-5">
        <Link to="/" aria-label="Krikbuzz Live, live match" className="rounded-md">
          <Logo />
        </Link>
        <nav aria-label="Main" className="ml-8 hidden h-full lg:flex">
          {LINKS.map((link) => (
            <NavLink
              key={link.to}
              to={link.to}
              end
              className={({ isActive }) =>
                cx(
                  'flex items-center border-b-2 px-4 text-sm font-bold transition -outline-offset-4',
                  isActive
                    ? 'border-accent text-text'
                    : 'border-transparent text-muted hover:text-text',
                )
              }
            >
              {link.label}
            </NavLink>
          ))}
        </nav>
        <div className="ml-auto flex items-center">
          <span className="mr-3 hidden sm:block">
            <ConnectionBadge />
          </span>
          <Link
            to="/leaderboard"
            aria-label="Leaderboard"
            title="Leaderboard"
            className="inline-flex size-11 items-center justify-center rounded-lg text-muted hover:bg-raised hover:text-text lg:hidden"
          >
            <Trophy aria-hidden className="size-5" />
          </Link>
          <IconButton label="Wicket notifications" onClick={() => setIsNotificationOpen(true)}>
            {status === 'on' ? (
              <BellRing aria-hidden className="size-5 text-accent" />
            ) : (
              <Bell aria-hidden className="size-5" />
            )}
          </IconButton>
          <IconButton
            label={theme === 'dark' ? 'Use light theme' : 'Use dark theme'}
            onClick={toggleTheme}
          >
            {theme === 'dark' ? (
              <Sun aria-hidden className="size-5" />
            ) : (
              <Moon aria-hidden className="size-5" />
            )}
          </IconButton>
          {user ? (
            <ProfileMenu />
          ) : (
            <>
              <IconButton
                label="Log in"
                className="max-sm:flex sm:hidden"
                disabled={!isReady}
                onClick={() => openDialog('login')}
              >
                <UserRound aria-hidden className="size-5" />
              </IconButton>
              <span className="ml-2 hidden sm:block">
                <Button className="short:min-h-9" disabled={!isReady} onClick={() => openDialog('login')}>
                  Log in
                </Button>
              </span>
            </>
          )}
        </div>
      </div>
      <NotificationDialog
        isOpen={isNotificationOpen}
        onClose={() => setIsNotificationOpen(false)}
        status={status}
        onStatusChange={setStatus}
      />
    </header>
  );
}
