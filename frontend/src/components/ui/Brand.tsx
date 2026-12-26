import type { TeamCode } from '../../../../shared/types';
import { cx } from '../../utils/format';

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" aria-hidden className={className}>
      <g className="fill-accent">
        <rect x="4" y="12" width="5" height="32" rx="2.5" />
        <rect x="14" y="12" width="5" height="32" rx="2.5" />
        <rect x="24" y="12" width="5" height="32" rx="2.5" />
      </g>
      <path
        d="M4 7h11M18 7h11"
        className="stroke-text"
        strokeWidth="3.5"
        strokeLinecap="round"
      />
      <circle cx="36" cy="34" r="10" className="fill-wicket-solid stroke-bg" strokeWidth="3" />
      <path
        d="M31.5 27.500c3.5 3.8 3.5 9.2 0 13"
        fill="none"
        stroke="#fff"
        strokeWidth="1.6"
        strokeDasharray="2 1.6"
      />
    </svg>
  );
}

export function Logo() {
  return (
    <span className="flex items-center gap-2 xs:gap-2.5">
      <LogoMark className="size-8 shrink-0" />
      <span className="hidden text-[1.0625rem] leading-none 2xs:inline font-extrabold tracking-tight whitespace-nowrap">
        Krikbuzz<span className="hidden text-accent xs:inline"> Live</span>
      </span>
    </span>
  );
}

const TEAM_COLORS: Record<TeamCode, [string, string, string]> = {
  IND: ['#1d4ed8', '#f59e0b', '#ffffff'],
  AUS: ['#facc15', '#15803d', '#0b1728'],
};

export const teamColor = (code: TeamCode) => TEAM_COLORS[code][0];

export function TeamBadge({ code, className }: { code: TeamCode; className?: string }) {
  const [base, stripe, text] = TEAM_COLORS[code];
  return (
    <svg viewBox="0 0 48 54" aria-hidden className={cx('shrink-0', className)}>
      <path d="M24 2 45 8v20c0 12-9 20-21 24C12 48 3 40 3 28V8Z" fill={base} />
      <path d="M3 36.5 45 24v4c0 3.5-.8 6.7-2.2 9.500L9 46.800C5.3 42 3 36 3 36.500Z" fill={stripe} />
      <text
        x="24"
        y="23"
        textAnchor="middle"
        fontSize="15"
        fontWeight="700"
        fill={text}
        fontFamily="Barlow Condensed, sans-serif"
      >
        {code}
      </text>
    </svg>
  );
}
