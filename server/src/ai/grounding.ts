import type { BallEvent } from '../../../shared/types.js';

const NUMBER_WORDS: Record<string, number> = {
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  fifty: 50,
  hundred: 100,
};

const UNVERIFIABLE_DETAILS =
  /\b(cover|covers|mid-?wicket|mid-?on|mid-?off|long-?on|long-?off|square|point|third man|fine leg|slip|gully|crowd|stadium|fans?|kmph|km\/h|mph|pace|yorker|bouncer|spin|googly|swing|full toss|injur\w*|career|record|history|debut|hundredth|drive[sn]?|drove|pull(s|ed)?|hook(s|ed)?|sweep|swept|flick(s|ed)?|cut shot|straight)\b/i;
const WICKET_WORDS = /\b(out|wicket|dismiss\w*|departs?|gone|bowled|caught|lbw|stumped|falls?|strikes)\b/i;
const MAX_LINE_LENGTH = 160;

export function numbersIn(text: string): number[] {
  const digits = (text.match(/\d+(\.\d+)?/g) ?? []).map(Number);
  const words = (text.toLowerCase().match(/[a-z]+/g) ?? [])
    .filter((word) => Object.hasOwn(NUMBER_WORDS, word))
    .map((word) => NUMBER_WORDS[word]);
  return [...digits, ...words];
}

function mentions(text: string, fullName: string): boolean {
  const surname = fullName.split(' ').at(-1)!;
  return text.toLowerCase().includes(surname.toLowerCase());
}

export function isCommentaryGrounded(text: string, ball: BallEvent): boolean {
  if (text.length < 8 || text.length > MAX_LINE_LENGTH) return false;
  if (UNVERIFIABLE_DETAILS.test(text)) return false;
  if (!mentions(text, ball.batsman) && !mentions(text, ball.bowler)) return false;

  const allowedNumbers = new Set([ball.runs, ball.batRuns, ball.extraRuns]);
  if (!numbersIn(text).every((number) => allowedNumbers.has(number))) return false;

  if (ball.dismissal) {
    return WICKET_WORDS.test(text) && mentions(text, ball.dismissal.playerOut);
  }
  if (/\b(wicket|dismiss\w*|caught|lbw|stumped|departs?)\b/i.test(text)) return false;
  if (/\bsingle\b/i.test(text) && ball.runs !== 1) return false;
  if (/\b(dot|no run|scoreless)\b/i.test(text) && ball.runs !== 0) return false;
  if (ball.batRuns === 4 && !/\b(four|4|boundary)\b/i.test(text)) return false;
  if (ball.batRuns === 6 && !/\b(six|6|maximum)\b/i.test(text)) return false;
  if (![4, 6].includes(ball.batRuns) && /\b(boundary|maximum)\b/i.test(text)) return false;
  if (ball.extraType === 'wide' && !/wide/i.test(text)) return false;
  if (ball.extraType === 'no-ball' && !/no[- ]ball/i.test(text)) return false;
  if (ball.extraType !== 'wide' && /\bwide\b/i.test(text)) return false;
  if (ball.extraType !== 'no-ball' && /\bno[- ]ball\b/i.test(text)) return false;
  return true;
}

export function containsOnlyKnownNumbers(text: string, facts: unknown): boolean {
  const known = new Set(numbersIn(JSON.stringify(facts)));
  return numbersIn(text).every((number) => known.has(number));
}
