import { z } from 'zod';
import type { AiClient } from '../ai/aiClient.js';
import { containsOnlyKnownNumbers } from '../ai/grounding.js';
import type { InningsSummaryView, TextSource } from '../../../shared/types.js';
import {
  type InningsFacts,
  type InningsSummary,
  InningsSummaryModel,
} from '../models/InningsSummary.js';
import { logger } from '../utils/logger.js';
import type { EventBus } from './eventBus.js';

const MAX_ATTEMPTS = 3;
const RETRY_MS = 5_000;
const MAX_TEXT_LENGTH = 500;

const responseSchema = z.object({
  summary: z.string(),
  highlights: z.array(z.string()).length(3),
});

const SYSTEM_PROMPT = `You summarise one completed innings of a simulated T20 cricket match.
Write a summary of two short sentences and exactly three highlights of one sentence each.
Use only facts present in the input JSON. Copy numbers exactly as digits. Do not calculate new numbers.
Never mention weather, crowds, shot types, records, player history or anything missing from the input.`;

export function describeInnings(facts: InningsFacts): { summary: string; highlights: string[] } {
  const [batter] = facts.topBatters;
  const [bowler] = facts.topBowlers;
  return {
    summary: `${facts.battingTeam} made ${facts.runs}/${facts.wickets} in ${facts.overs} overs at a run rate of ${facts.runRate}.`,
    highlights: [
      `${batter.name} top-scored with ${batter.runs} from ${batter.balls} balls.`,
      `${bowler.name} finished with ${bowler.wickets}/${bowler.runs} in ${bowler.overs} overs.`,
      `${facts.bestPartnership.batters.join(' and ')} added ${facts.bestPartnership.runs}, the best partnership.`,
    ],
  };
}

export function toSummaryView(document: InningsSummary): InningsSummaryView {
  const { matchId, cycle, innings, team, scoreText, summary, highlights, source } = document;
  return { matchId, cycle, innings, team, scoreText, summary, highlights, source };
}

export class SummaryService {
  private isWorking = false;

  constructor(
    private readonly matchId: string,
    private readonly ai: AiClient,
    private readonly bus: EventBus,
  ) {}

  async tick(): Promise<void> {
    if (this.isWorking) return;
    this.isWorking = true;
    try {
      const job = await InningsSummaryModel.findOne({
        matchId: this.matchId,
        status: 'pending',
        availableAt: { $lte: new Date() },
      }).lean<InningsSummary>();
      if (job) await this.process(job);
    } finally {
      this.isWorking = false;
    }
  }

  private async process(job: InningsSummary): Promise<void> {
    const { cycle, innings, facts } = job;
    const key = { matchId: this.matchId, cycle, innings };
    try {
      const result = await this.ai.generate({
        purpose: 'summary',
        system: SYSTEM_PROMPT,
        input: facts,
        schema: responseSchema,
        timeoutMs: 15_000,
        maxOutputTokens: 500,
      });
      const isValid = [result.summary, ...result.highlights].every(
        (text) =>
          text.length >= 5 && text.length <= MAX_TEXT_LENGTH && containsOnlyKnownNumbers(text, facts),
      );
      if (!isValid) throw new Error('The summary failed fact checking');
      await this.finish(job, result, 'ai');
    } catch (error) {
      logger.warn({ err: error, cycle, innings }, 'Innings summary attempt failed');
      if (job.attempts + 1 >= MAX_ATTEMPTS || !this.ai.isConfigured) {
        await this.finish(job, describeInnings(facts), 'fallback');
        return;
      }
      await InningsSummaryModel.updateOne(key, {
        $inc: { attempts: 1 },
        $set: { availableAt: new Date(Date.now() + RETRY_MS) },
      });
    }
  }

  private async finish(
    job: InningsSummary,
    content: { summary: string; highlights: string[] },
    source: TextSource,
  ): Promise<void> {
    const { matchId, cycle, innings } = job;
    await InningsSummaryModel.updateOne(
      { matchId, cycle, innings },
      { $set: { ...content, source, status: 'done' } },
    );
    this.bus.publish({
      type: 'innings_summary',
      matchId,
      summary: toSummaryView({ ...job, ...content, source }),
    });
  }
}

export async function getSummaries(matchId: string): Promise<InningsSummaryView[]> {
  const summaries = await InningsSummaryModel.find({ matchId, status: 'done' })
    .sort({ cycle: -1, innings: -1 })
    .limit(4)
    .lean<InningsSummary[]>();
  return summaries.map(toSummaryView);
}
