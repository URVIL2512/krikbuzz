import type { InningsNumber } from '../../../shared/types.js';
import { toInningsCard } from '../cricket/snapshot.js';
import type { MatchState } from '../cricket/types.js';
import type { InningsFacts } from '../models/InningsSummary.js';

export function buildInningsFacts(
  state: MatchState,
  inningsNumber: InningsNumber,
): { scoreText: string; facts: InningsFacts } {
  const card = toInningsCard(state.innings[inningsNumber - 1]);
  const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
  const topBatters = [...card.batters].sort((a, b) => b.runs - a.runs || a.balls - b.balls);
  const topBowlers = [...card.bowlers].sort((a, b) => b.wickets - a.wickets || a.runs - b.runs);
  const bestPartnership = [...card.partnerships].sort((a, b) => b.runs - a.runs)[0];
  const bestOver = [...card.overHistory].sort((a, b) => b.runs - a.runs)[0];

  return {
    scoreText: `${card.runs}/${card.wickets} (${card.overs} overs)`,
    facts: {
      battingTeam: card.battingTeam.name,
      bowlingTeam: card.bowlingTeam.name,
      innings: inningsNumber,
      runs: card.runs,
      wickets: card.wickets,
      overs: card.overs,
      runRate: card.runRate,
      target: card.target,
      fours: sum(card.batters.map((batter) => batter.fours)),
      sixes: sum(card.batters.map((batter) => batter.sixes)),
      extras: card.extras.total,
      topBatters: topBatters.slice(0, 2).map(({ name, runs, balls }) => ({ name, runs, balls })),
      topBowlers: topBowlers
        .slice(0, 2)
        .map(({ name, wickets, runs, overs }) => ({ name, wickets, runs, overs })),
      bestPartnership: {
        batters: bestPartnership.batters,
        runs: bestPartnership.runs,
        balls: bestPartnership.balls,
      },
      bestOver: { over: bestOver.over, runs: bestOver.runs },
      matchResult: state.result?.text ?? null,
    },
  };
}
