import crypto from 'node:crypto';

/**
 * Built-in Background Job Queue & Cron Scheduler for DjongJS.
 * Supports concurrency limits, priority ordering, retries with backoff,
 * timeouts, Dead Letter Queue (DLQ), pause/resume, and cron schedules.
 * Zero Redis or external worker daemon required.
 */

/**
 * Parses a numeric millisecond value or duration string ('500ms', '5s', '2m', '1h') into milliseconds.
 */
function parseInterval(spec) {
  if (typeof spec === 'number') return spec;
  const match = String(spec).trim().match(/^(\d+)(ms|s|m|h)$/);
  if (!match) throw new Error(`Invalid interval "${spec}". Use e.g. "500ms", "5s", "2m", "1h".`);
  const val = Number(match[1]);
  const unit = match[2];
  const mult = { ms: 1, s: 1000, m: 60_000, h: 3_600_000 }[unit];
  return val * mult;
}

/**
 * In-process background job queue and interval scheduler with priorities, retries, timeouts, and a dead-letter queue.
 */
export class DjongJobs {
  /**
   * Creates a job queue instance with configurable worker concurrency.
   */
  constructor(options = {}) {
    this.concurrency = options.concurrency ?? 4;
    this.handlers = new Map();
    this.jobs = new Map();
    this.pending = [];
    this.deadLetter = [];
    this.runningCount = 0;
    this.paused = false;
    this.crons = [];
    this.timers = [];
    this.listeners = new Map();
  }

  /**
   * Registers a named job handler function.
   */
  define(name, handler) {
    this.handlers.set(name, handler);
  }

  /**
   * Subscribes to queue lifecycle events ('completed', 'failed', 'dead') and returns an unsubscribe function.
   */
  on(event, fn) {
    if (!this.listeners.has(event)) this.listeners.set(event, new Set());
    this.listeners.get(event).add(fn);
    return () => this.listeners.get(event)?.delete(fn);
  }

  /**
   * Dispatches a lifecycle event to registered listeners while isolating listener errors from job execution.
   */
  _emit(event, payload) {
    const subs = this.listeners.get(event);
    if (!subs) return;
    for (const fn of subs) {
      try {
        fn(payload);
      } catch {
        // ignore listener errors
      }
    }
  }

  /**
   * Pauses dispatching of newly queued jobs without aborting already running jobs.
   */
  pause() {
    this.paused = true;
  }

  /**
   * Resumes queue dispatching and immediately drains eligible pending jobs.
   */
  resume() {
    this.paused = false;
    this._drain();
  }

  /**
   * Creates and indexes a new job record with default retry, backoff, and timeout settings.
   */
  _createJobRecord(name, payload, opts) {
    // Use an 8-character UUID prefix when no custom job ID is supplied.
    const id = opts.id || crypto.randomUUID().slice(0, 8);
    const job = {
      id,
      name,
      payload,
      priority: opts.priority ?? 0,
      retries: opts.retries ?? 2,
      backoffMs: opts.backoffMs ?? 200,
      timeoutMs: opts.timeoutMs ?? 0,
      attempts: 0,
      status: opts.delayMs > 0 ? 'delayed' : 'queued',
      result: undefined,
      error: null,
      createdAt: new Date().toISOString(),
      finishedAt: null,
    };
    this.jobs.set(id, job);
    return job;
  }

  /**
   * Enqueues a job and resolves with its return value once completed.
   */
  enqueue(name, payload, opts = {}) {
    if (!this.handlers.has(name)) {
      return Promise.reject(new Error(`Queue job "${name}" is not defined`));
    }

    const job = this._createJobRecord(name, payload, opts);
    const delayMs = opts.delayMs ?? 0;

    return new Promise((resolve, reject) => {
      job._resolve = resolve;
      job._reject = reject;

      const pushToQueue = () => {
        job.status = 'queued';
        this.pending.push(job);
        // Re-sort descending so higher-priority jobs are shifted first.
        this.pending.sort((a, b) => b.priority - a.priority);
        this._drain();
      };

      if (delayMs > 0) {
        const t = setTimeout(pushToQueue, delayMs);
        // Allow Node to exit cleanly if only delayed timers remain.
        t.unref?.();
        this.timers.push(t);
      } else {
        pushToQueue();
      }
    });
  }

  /**
   * Fire-and-forget enqueue: returns the job record immediately ({ id, status }).
   */
  enqueueBackground(name, payload, opts = {}) {
    const jobPromise = this.enqueue(name, payload, opts);
    // Attach a no-op catch handler so terminal job failures do not trigger unhandledRejection.
    jobPromise.catch(() => {});
    const latest = [...this.jobs.values()].at(-1);
    return { id: latest?.id, status: latest?.status };
  }

  /**
   * Starts pending jobs up to the configured concurrency limit unless the queue is paused.
   */
  _drain() {
    if (this.paused) return;
    while (this.runningCount < this.concurrency && this.pending.length > 0) {
      const job = this.pending.shift();
      this.runningCount += 1;
      this._execute(job);
    }
  }

  /**
   * Runs a job handler, rejecting if timeoutMs elapses before completion.
   */
  async _runWithTimeout(handler, payload, timeoutMs) {
    if (!timeoutMs || timeoutMs <= 0) {
      return handler(payload);
    }
    let timer;
    try {
      return await Promise.race([
        Promise.resolve(handler(payload)),
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error(`Job timed out after ${timeoutMs}ms`)), timeoutMs);
          timer.unref?.();
        }),
      ]);
    } finally {
      // Always clear the timeout timer when the handler settles first to avoid leaking timers.
      clearTimeout(timer);
    }
  }

  /**
   * Executes a job with exponential backoff retries, moving exhausted jobs to the dead-letter queue.
   */
  async _execute(job) {
    const handler = this.handlers.get(job.name);
    job.status = 'running';

    try {
      while (true) {
        job.attempts += 1;
        try {
          const result = await this._runWithTimeout(handler, job.payload, job.timeoutMs);
          job.status = 'completed';
          job.result = result;
          job.finishedAt = new Date().toISOString();
          this._emit('completed', job);
          job._resolve?.(result);
          break;
        } catch (err) {
          // Retry up to job.retries times (total attempts = 1 + retries) with capped exponential backoff.
          if (job.attempts <= job.retries) {
            const backoff = Math.min(job.backoffMs * 2 ** (job.attempts - 1), 10_000);
            await new Promise((r) => setTimeout(r, backoff));
            continue;
          }
          job.status = 'failed';
          job.error = err?.message || String(err);
          job.finishedAt = new Date().toISOString();
          // Store a snapshot in the dead-letter queue before notifying listeners and rejecting the caller.
          this.deadLetter.push({ ...job });
          this._emit('failed', job);
          this._emit('dead', job);
          job._reject?.(err);
          break;
        }
      }
    } finally {
      this.runningCount -= 1;
      this._drain();
    }
  }

  /**
   * Returns a sanitized snapshot of a job by ID, or null if not found.
   */
  getJob(id) {
    const j = this.jobs.get(id);
    if (!j) return null;
    // Strip internal promise callbacks from the public job view.
    const { _resolve, _reject, ...clean } = j;
    return clean;
  }

  /**
   * Lists sanitized job snapshots, optionally filtered by status.
   */
  listJobs(status) {
    const all = [...this.jobs.values()].map(({ _resolve, _reject, ...clean }) => clean);
    return status ? all.filter((j) => j.status === status) : all;
  }

  /**
   * Lists sanitized snapshots of all jobs currently in the dead-letter queue.
   */
  listDeadLetter() {
    return this.deadLetter.map(({ _resolve, _reject, ...clean }) => clean);
  }

  /**
   * Removes a job from the dead-letter queue and re-enqueues it with its original options, or returns null if missing.
   */
  retryDeadLetter(id) {
    const idx = this.deadLetter.findIndex((j) => j.id === id);
    if (idx === -1) return null;
    const [dead] = this.deadLetter.splice(idx, 1);
    return this.enqueue(dead.name, dead.payload, {
      priority: dead.priority,
      retries: dead.retries,
      backoffMs: dead.backoffMs,
      timeoutMs: dead.timeoutMs,
    });
  }

  /**
   * Returns aggregate counts and queue state metrics.
   */
  stats() {
    const list = this.listJobs();
    return {
      paused: this.paused,
      concurrency: this.concurrency,
      running: this.runningCount,
      queued: this.pending.length,
      completed: list.filter((j) => j.status === 'completed').length,
      failed: list.filter((j) => j.status === 'failed').length,
      deadLetter: this.deadLetter.length,
    };
  }

  /**
   * Schedules a recurring job at the specified interval and returns a function to stop it.
   */
  every(intervalSpec, name, handler) {
    const ms = parseInterval(intervalSpec);
    this.crons.push({ name, interval: intervalSpec, ms });
    const timer = setInterval(async () => {
      try {
        await handler();
      } catch (err) {
        // Log and continue so one failing tick does not kill future scheduled runs.
        console.error(`[djong:cron:${name}] error:`, err);
      }
    }, ms);
    timer.unref?.();
    this.timers.push(timer);
    return () => clearInterval(timer);
  }

  /**
   * Returns a shallow copy of registered recurring schedule metadata.
   */
  listCrons() {
    return [...this.crons];
  }

  /**
   * Cancels all active delayed-job timeouts and recurring cron intervals.
   */
  stopAll() {
    for (const t of this.timers) {
      // Clear as both interval and timeout since this.timers tracks both timer kinds.
      clearInterval(t);
      clearTimeout(t);
    }
    this.timers = [];
  }
}
