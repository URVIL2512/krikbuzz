import type { KeyboardEvent, ReactNode } from 'react';
import { cx } from '../../utils/format';

export interface TabItem<T extends string> {
  id: T;
  label: string;
  icon?: ReactNode;
  badge?: number;
}

interface TabsProps<T extends string> {
  name: string;
  items: TabItem<T>[];
  active: T;
  onChange: (id: T) => void;
  isStretched?: boolean;
}

export function Tabs<T extends string>({
  name,
  items,
  active,
  onChange,
  isStretched = false,
}: TabsProps<T>) {
  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (step === 0) return;
    event.preventDefault();
    const index = items.findIndex((item) => item.id === active);
    const next = items[(index + step + items.length) % items.length];
    onChange(next.id);
    document.getElementById(`${name}-tab-${next.id}`)?.focus();
  }

  return (
    <div
      role="tablist"
      aria-label={name}
      onKeyDown={handleKeyDown}
      className="no-scrollbar flex overflow-x-auto border-b border-line"
    >
      {items.map((item) => {
        const isActive = item.id === active;
        return (
          <button
            key={item.id}
            id={`${name}-tab-${item.id}`}
            type="button"
            role="tab"
            aria-selected={isActive}
            aria-controls={`${name}-panel`}
            tabIndex={isActive ? 0 : -1}
            onClick={() => onChange(item.id)}
            className={cx(
              '-mb-px flex min-h-12 items-center justify-center gap-2 border-b-2 px-2 text-sm xs:px-3 font-bold whitespace-nowrap transition -outline-offset-2',
              isStretched && 'flex-1',
              isActive
                ? 'border-accent text-text'
                : 'border-transparent text-muted hover:text-text',
            )}
          >
            {item.icon}
            {item.label}
            {Boolean(item.badge) && (
              <span className="rounded-full bg-accent px-1.5 text-[0.6875rem] leading-4 text-on-accent">
                {item.badge! > 99 ? '99+' : item.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export function TabPanel({
  name,
  active,
  className,
  children,
}: {
  name: string;
  active: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      id={`${name}-panel`}
      role="tabpanel"
      aria-labelledby={`${name}-tab-${active}`}
      className={className}
    >
      {children}
    </div>
  );
}
