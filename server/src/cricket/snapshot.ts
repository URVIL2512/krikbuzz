import type {
  BatterLine,
  BowlerLine,
  InningsCard,
  MatchListItem,
  MatchSnapshot,
  PartnershipLine,
  PredictionTarget,
} from '../../../shared/types.js';
import { currentInnings } from './engine.js';
import {
  BALLS_PER_INNINGS,
  formatOvers,
  OVERS_PER_INNINGS,
  requiredRunRate,
  runRate,
  strikeRate,
} from './rules.js';
import { playerName, teamInfo, TEAMS } from './teams.js';
import type { BatterState, InningsState, MatchState, PartnershipState } from './types.js';

export const MATCH_TITLE = 'India vs Australia, Simulated T20';

function dismissalText(innings: InningsState, batter: BatterState): string {
  if (!batter.dismissal) return 'not out';
  const { kind, bowler, fielder } = batter.dismissal;
  const bowlerName = playerName(innings.bowlingTeam, bowler);
  const fielderName = fielder === undefined ? '' : playerName(innings.bowlingTeam, fielder);
  if (kind === 'caught') return `c ${fielderName} b ${bowlerName}`;
  if (kind === 'stumped') return `st ${fielderName} b ${bowlerName}`;
  if (kind === 'run out') return `run out (${fielderName})`;
  return `${kind === 'lbw' ? 'lbw' : ''} b ${bowlerName}`.trim();
}

function toBatterLine(innings: InningsState, batter: BatterState): BatterLine {
  return {
    name: playerName(innings.battingTeam, batter.player),
    runs: batter.runs,
    balls: batter.balls,
    fours: batter.fours,
    sixes: batter.sixes,
    strikeRate: strikeRate(batter.runs, batter.balls),
    isOut: batter.isOut,
    dismissalText: dismissalText(innings, batter),
    onStrike: !innings.isComplete && batter.player === innings.striker,
  };
}

function toPartnershipLine(
  innings: InningsState,
  partnership: PartnershipState,
  index: number,
): PartnershipLine {
  return {
    wicket: index + 1,
    runs: partnership.runs,
    balls: partnership.balls,
    batters: [
      playerName(innings.battingTeam, partnership.batters[0]),
      playerName(innings.battingTeam, partnership.batters[1]),
    ],
  };
}

export function toInningsCard(innings: InningsState): InningsCard {
  const { battingTeam, bowlingTeam } = innings;
  const { wides, noBalls, byes, legByes } = innings.extras;
  const ballsRemaining = BALLS_PER_INNINGS - innings.legalBalls;
  const runsRequired = innings.target === null ? null : Math.max(0, innings.target - innings.runs);
  const partnerships = innings.partnerships.map((entry, index) =>
    toPartnershipLine(innings, entry, index),
  );
  const bowlers: BowlerLine[] = innings.bowlers.map((bowler) => ({
    name: playerName(bowlingTeam, bowler.player),
    overs: formatOvers(bowler.legalBalls),
    maidens: bowler.maidens,
    runs: bowler.runs,
    wickets: bowler.wickets,
    economy: runRate(bowler.runs, bowler.legalBalls),
    wides: bowler.wides,
    noBalls: bowler.noBalls,
  }));

  return {
    number: innings.number,
    battingTeam: teamInfo(battingTeam),
    bowlingTeam: teamInfo(bowlingTeam),
    runs: innings.runs,
    wickets: innings.wickets,
    legalBalls: innings.legalBalls,
    overs: formatOvers(innings.legalBalls),
    runRate: runRate(innings.runs, innings.legalBalls),
    extras: { wides, noBalls, byes, legByes, total: wides + noBalls + byes + legByes },
    batters: innings.batters.map((batter) => toBatterLine(innings, batter)),
    yetToBat: TEAMS[battingTeam].players.slice(innings.batters.length),
    bowlers,
    partnerships,
    currentPartnership: partnerships[partnerships.length - 1],
    fallOfWickets: innings.fallOfWickets.map((wicket, index) => ({
      wicket: index + 1,
      runs: wicket.runs,
      overs: formatOvers(wicket.legalBalls),
      player: playerName(battingTeam, wicket.player),
    })),
    overHistory: innings.overs
      .filter((over) => over.balls.length > 0)
      .map((over) => ({
        over: over.over,
        runs: over.runs,
        wickets: over.wickets,
        bowler: playerName(bowlingTeam, over.bowler),
        balls: over.balls,
        complete: over.complete,
      })),
    recentBalls: innings.recentBalls,
    target: innings.target,
    runsRequired,
    ballsRemaining,
    requiredRunRate: runsRequired === null ? null : requiredRunRate(runsRequired, ballsRemaining),
    striker: playerName(battingTeam, innings.striker),
    nonStriker: playerName(battingTeam, innings.nonStriker),
    bowler: playerName(bowlingTeam, innings.bowler),
    freeHit: innings.freeHit,
    isComplete: innings.isComplete,
  };
}

export function getPredictionTarget(state: MatchState): PredictionTarget | null {
  const innings = currentInnings(state);
  if (innings.isComplete) return innings.number === 1 ? { innings: 2, over: 1 } : null;
  const over = innings.overs[innings.overs.length - 1];
  if (over.balls.length === 0) return { innings: innings.number, over: over.over };
  if (over.over < OVERS_PER_INNINGS) return { innings: innings.number, over: over.over + 1 };
  return innings.number === 1 ? { innings: 2, over: 1 } : null;
}

function describeSituation(state: MatchState): string {
  if (state.result) return state.result.text;
  const innings = currentInnings(state);
  const battingName = TEAMS[innings.battingTeam].name;
  if (innings.isComplete) {
    return `Innings break: ${TEAMS[innings.bowlingTeam].name} need ${innings.runs + 1} to win`;
  }
  if (innings.target === null) return `${battingName} batting first`;
  const runsRequired = innings.target - innings.runs;
  const ballsRemaining = BALLS_PER_INNINGS - innings.legalBalls;
  return `${battingName} need ${runsRequired} from ${ballsRemaining} balls`;
}

function matchStatus(state: MatchState): MatchSnapshot['status'] {
  if (state.result) return 'completed';
  return currentInnings(state).isComplete ? 'innings_break' : 'live';
}

export function toMatchSnapshot(
  matchId: string,
  state: MatchState,
  seq: number,
  updatedAt: Date,
): MatchSnapshot {
  return {
    id: matchId,
    title: MATCH_TITLE,
    isSimulated: true,
    status: matchStatus(state),
    cycle: state.cycle,
    seq,
    teams: [teamInfo('IND'), teamInfo('AUS')],
    tossText: `${TEAMS[state.tossWinner].name} won the toss and chose to ${state.tossDecision}`,
    situation: describeSituation(state),
    currentInnings: currentInnings(state).number,
    innings: state.innings.map(toInningsCard),
    predictionTarget: getPredictionTarget(state),
    result: state.result,
    previousResult: state.previousResult,
    updatedAt: updatedAt.toISOString(),
  };
}

export function toMatchListItem(matchId: string, state: MatchState, seq: number): MatchListItem {
  const innings = currentInnings(state);
  return {
    id: matchId,
    title: MATCH_TITLE,
    isSimulated: true,
    status: matchStatus(state),
    teams: [teamInfo('IND'), teamInfo('AUS')],
    innings: innings.number,
    battingTeam: innings.battingTeam,
    score: { runs: innings.runs, wickets: innings.wickets },
    overs: formatOvers(innings.legalBalls),
    target: innings.target,
    seq,
    latestSeq: seq,
    cycle: state.cycle,
    predictionTarget: getPredictionTarget(state),
  };
}

