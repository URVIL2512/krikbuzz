import { type ReactNode, useState } from 'react';
import type { InningsCard, MatchSnapshot } from '../../../../shared/types';
import { cx } from '../../utils/format';
import { TeamBadge } from '../ui/Brand';
import { OverHistory } from './OverHistory';

const NUMBER_CELL = 'score-text px-1 text-right text-lg font-semibold sm:px-3';
const HEAD_CELL = 'px-1 py-2 text-right text-xs font-bold text-muted sm:px-3';

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="mb-1 text-lg font-extrabold">{title}</h3>
      {children}
    </section>
  );
}

function BattingTable({ innings }: { innings: InningsCard }) {
  return (
    <table className="w-full table-fixed text-sm">
      <thead>
        <tr className="border-b border-line">
          <th scope="col" className="py-2 text-left text-xs font-bold text-muted">
            Batter
          </th>
          <th scope="col" className={cx(HEAD_CELL, 'w-9 sm:w-16')}>R</th>
          <th scope="col" className={cx(HEAD_CELL, 'w-9 sm:w-16')}>B</th>
          <th scope="col" className={cx(HEAD_CELL, 'w-8 sm:w-16')}>4s</th>
          <th scope="col" className={cx(HEAD_CELL, 'w-8 sm:w-16')}>6s</th>
          <th scope="col" className={cx(HEAD_CELL, 'w-13 sm:w-20')}>SR</th>
        </tr>
      </thead>
      <tbody>
        {innings.batters.map((batter) => (
          <tr key={batter.name} className="border-b border-line">
            <th scope="row" className="py-2.5 pr-2 text-left font-bold">
              {batter.name}
              {batter.onStrike && (
                <span
                  role="img"
                  aria-label="On strike"
                  className="ml-1.5 inline-block size-2 rounded-full bg-accent"
                />
              )}
              <span
                className={cx(
                  'block text-xs font-medium',
                  batter.isOut ? 'text-muted' : 'text-accent',
                )}
              >
                {batter.dismissalText}
              </span>
            </th>
            <td className={cx(NUMBER_CELL, 'text-xl font-bold')}>{batter.runs}</td>
            <td className={cx(NUMBER_CELL, 'text-muted')}>{batter.balls}</td>
            <td className={cx(NUMBER_CELL, 'text-muted')}>{batter.fours}</td>
            <td className={cx(NUMBER_CELL, 'text-muted')}>{batter.sixes}</td>
            <td className={cx(NUMBER_CELL, 'text-muted')}>{batter.strikeRate.toFixed(1)}</td>
          </tr>
        ))}
        <tr className="border-b border-line">
          <th scope="row" className="py-2.5 text-left font-bold">
            Extras
          </th>
          <td colSpan={5} className="py-2.5 text-right">
            <span className="score-text text-lg font-bold">{innings.extras.total}</span>
            <span className="ml-2 text-xs text-muted">
              wd {innings.extras.wides}, nb {innings.extras.noBalls}, b {innings.extras.byes}, lb{' '}
              {innings.extras.legByes}
            </span>
          </td>
        </tr>
        <tr>
          <th scope="row" className="py-3 text-left text-base font-extrabold">
            Total
          </th>
          <td colSpan={5} className="py-3 text-right">
            <span className="score-text text-2xl font-bold">
              {innings.runs}/{innings.wickets}
            </span>
            <span className="ml-2 text-xs text-muted">
              {innings.overs} overs, {innings.runRate.toFixed(2)} per over
            </span>
          </td>
        </tr>
      </tbody>
    </table>
  );
}

function BowlingTable({ innings }: { innings: InningsCard }) {
  return (
    <table className="w-full table-fixed text-sm">
      <thead>
        <tr className="border-b border-line">
          <th scope="col" className="py-2 text-left text-xs font-bold text-muted">
            Bowler
          </th>
          <th scope="col" className={cx(HEAD_CELL, 'w-11 sm:w-16')}>O</th>
          <th scope="col" className={cx(HEAD_CELL, 'w-8 sm:w-16')}>M</th>
          <th scope="col" className={cx(HEAD_CELL, 'w-9 sm:w-16')}>R</th>
          <th scope="col" className={cx(HEAD_CELL, 'w-8 sm:w-16')}>W</th>
          <th scope="col" className={cx(HEAD_CELL, 'w-12 sm:w-20')}>Econ</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-line">
        {innings.bowlers.map((bowler) => (
          <tr key={bowler.name}>
            <th scope="row" className="py-2.5 pr-2 text-left font-bold">
              {bowler.name}
            </th>
            <td className={cx(NUMBER_CELL, 'text-muted')}>{bowler.overs}</td>
            <td className={cx(NUMBER_CELL, 'text-muted')}>{bowler.maidens}</td>
            <td className={cx(NUMBER_CELL, 'text-muted')}>{bowler.runs}</td>
            <td className={cx(NUMBER_CELL, 'text-xl font-bold')}>{bowler.wickets}</td>
            <td className={cx(NUMBER_CELL, 'text-muted')}>{bowler.economy.toFixed(1)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function FallOfWickets({ innings }: { innings: InningsCard }) {
  if (innings.fallOfWickets.length === 0) {
    return <p className="py-3 text-sm text-muted">No wicket has fallen.</p>;
  }
  return (
    <ol className="divide-y divide-line text-sm">
      {innings.fallOfWickets.map((fall) => (
        <li key={fall.wicket} className="flex items-baseline gap-3 py-2.5">
          <span className="score-text w-16 text-lg font-bold">
            {fall.runs}/{fall.wicket}
          </span>
          <span className="font-semibold">{fall.player}</span>
          <span className="ml-auto text-muted">{fall.overs} ov</span>
        </li>
      ))}
    </ol>
  );
}

function Partnerships({ innings }: { innings: InningsCard }) {
  return (
    <ol className="divide-y divide-line text-sm">
      {innings.partnerships.map((entry) => (
        <li key={entry.wicket} className="flex items-baseline gap-3 py-2.5">
          <span className="font-semibold">{entry.batters.join(' and ')}</span>
          <span className="ml-auto shrink-0">
            <span className="score-text text-lg font-bold">{entry.runs}</span>
            <span className="ml-1 text-muted">({entry.balls})</span>
          </span>
        </li>
      ))}
    </ol>
  );
}

export function Scorecard({ match }: { match: MatchSnapshot }) {
  const [selected, setSelected] = useState<number | null>(null);
  const innings =
    match.innings.find((card) => card.number === selected) ?? match.innings.at(-1)!;

  return (
    <div>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Choose innings">
        {match.innings.map((card) => (
          <button
            key={card.number}
            type="button"
            aria-pressed={card.number === innings.number}
            onClick={() => setSelected(card.number)}
            className={cx(
              'flex min-h-12 items-center gap-3 rounded-lg border px-4 text-left font-bold transition',
              card.number === innings.number
                ? 'border-accent bg-accent/10'
                : 'border-line text-muted hover:text-text',
            )}
          >
            <TeamBadge code={card.battingTeam.code} className="w-6" />
            {card.battingTeam.name}
            <span className="score-text text-xl">
              {card.runs}/{card.wickets}
            </span>
          </button>
        ))}
      </div>
      {innings.target !== null && (
        <p className="mt-4 font-bold text-highlight">
          Target {innings.target}.{' '}
          {match.result
            ? `${match.result.text}.`
            : `${innings.runsRequired} needed from ${innings.ballsRemaining} balls.`}
        </p>
      )}
      <div className="mt-6 grid gap-x-12 gap-y-8 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="space-y-8">
          <Section title="Batting">
            <BattingTable innings={innings} />
            {innings.yetToBat.length > 0 && (
              <p className="mt-2 text-sm text-muted">
                {innings.isComplete ? 'Did not bat' : 'Yet to bat'}: {innings.yetToBat.join(', ')}
              </p>
            )}
          </Section>
          <Section title="Bowling">
            <BowlingTable innings={innings} />
          </Section>
        </div>
        <div className="space-y-8">
          <Section title="Fall of wickets">
            <FallOfWickets innings={innings} />
          </Section>
          <Section title="Partnerships">
            <Partnerships innings={innings} />
          </Section>
        </div>
        <div className="xl:col-span-2">
          <Section title="Over by over">
            <OverHistory innings={innings} />
          </Section>
        </div>
      </div>
    </div>
  );
}
