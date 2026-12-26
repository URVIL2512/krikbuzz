import { cx } from '../../utils/format';

type BallTone = 'dot' | 'runs' | 'four' | 'six' | 'wicket' | 'extra';

const TONES: Record<BallTone, string> = {
  dot: 'bg-raised text-muted',
  runs: 'bg-raised text-text ring-1 ring-inset ring-line',
  four: 'bg-four text-on-ball',
  six: 'bg-six text-on-ball',
  wicket: 'bg-wicket-solid text-white',
  extra: 'text-highlight ring-1 ring-inset ring-highlight/70',
};

const SPOKEN: Record<string, string> = {
  W: 'Wicket',
  Wd: 'Wide',
  Nb: 'No-ball',
  '0': 'Dot ball',
  '4': 'Four',
  '6': 'Six',
};

function toneOf(symbol: string): BallTone {
  if (symbol === '0') return 'dot';
  if (symbol === '4') return 'four';
  if (symbol === '6') return 'six';
  if (symbol === 'W') return 'wicket';
  return /^\d$/.test(symbol) ? 'runs' : 'extra';
}

function describe(symbol: string): string {
  if (SPOKEN[symbol]) return SPOKEN[symbol];
  if (/^\d$/.test(symbol)) return `${symbol} run${symbol === '1' ? '' : 's'}`;
  return symbol
    .replace('Wd', 'Wide')
    .replace('Nb', 'No-ball')
    .replace('+', ' plus ')
    .replace(/(\d)lb/, '$1 leg byes')
    .replace(/(\d)b$/, '$1 byes');
}

interface BallChipProps {
  symbol: string;
  size?: 'small' | 'medium' | 'large';
}

const SIZES = {
  small: 'h-6 min-w-6 px-1 text-[0.6875rem]',
  medium: 'h-8 min-w-8 px-1.5 text-sm',
  large: 'h-10 min-w-10 px-2 text-base',
};

export function BallChip({ symbol, size = 'medium' }: BallChipProps) {
  return (
    <span
      role="img"
      aria-label={describe(symbol)}
      className={cx(
        'score-text inline-flex shrink-0 items-center justify-center rounded-full font-bold tracking-normal',
        SIZES[size],
        TONES[toneOf(symbol)],
      )}
    >
      {symbol === '0' ? '•' : symbol}
    </span>
  );
}

export function EmptyBall() {
  return (
    <span aria-hidden className="size-8 shrink-0 rounded-full border border-dashed border-line" />
  );
}
