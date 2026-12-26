import { logger } from '../utils/logger.js';

export class BackgroundWorker {
  private timer: NodeJS.Timeout | null = null;
  private current: Promise<void> = Promise.resolve();
  private stopped = false;

  constructor(
    private readonly tasks: (() => Promise<void>)[],
    private readonly shouldRun: () => boolean,
    private readonly intervalMs = 1000,
  ) {}

  start(): void {
    this.timer = setTimeout(() => {
      this.current = this.runTasks().then(() => {
        if (!this.stopped) this.start();
      });
    }, this.intervalMs);
  }

  async stop(): Promise<void> {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    await this.current;
  }

  private async runTasks(): Promise<void> {
    if (!this.shouldRun()) return;
    for (const task of this.tasks) {
      try {
        await task();
      } catch (error) {
        logger.error({ err: error }, 'Background task failed');
      }
    }
  }
}
