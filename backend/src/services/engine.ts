import { Worker } from 'node:worker_threads';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { analyzeGame, bestMove, hintMove, type EngineLevel } from '../checkers/engine.js';
import type { Move, Side } from '../checkers/rules.js';
import { adviseOnPosition, reviewGame, reviewMove } from '../checkers/coach.js';

type Fn = 'best' | 'hint' | 'analyze' | 'advise' | 'review' | 'reviewGame';

/**
 * Engine calls run on a small pool of worker threads (compiled build). Under the TypeScript dev
 * runner the worker file isn't compiled, so we fall back to running inline.
 */
const workerFile = fileURLToPath(new URL('../checkers/engineWorker.js', import.meta.url));
const POOL_SIZE = 3; // the Automaton, hints, reviews and the coach share it
const TIMEOUT_MS = 30_000;

interface Slot {
  worker: Worker;
  busy: number;
}
const pool: Slot[] = [];
const pending = new Map<number, { resolve: (v: any) => void; reject: (e: Error) => void; timer: NodeJS.Timeout; slot: Slot }>();
let nextId = 1;

function spawn(): Slot {
  const slot: Slot = { worker: new Worker(workerFile), busy: 0 };
  slot.worker.on('message', (msg: { id: number; result?: unknown; error?: string }) => {
    const p = pending.get(msg.id);
    if (!p) return;
    pending.delete(msg.id);
    clearTimeout(p.timer);
    slot.busy--;
    if (msg.error) p.reject(new Error(msg.error));
    else p.resolve(msg.result);
  });
  slot.worker.on('error', () => {
    // replace a crashed worker; its in-flight jobs time out
    const i = pool.indexOf(slot);
    if (i >= 0) pool[i] = spawn();
  });
  slot.worker.unref();
  return slot;
}

function run<T>(fn: Fn, args: unknown[]): Promise<T> {
  if (!existsSync(workerFile)) {
    if (fn === 'best') return Promise.resolve((bestMove(args[0] as string, args[1] as EngineLevel)?.path ?? null) as T);
    if (fn === 'hint') return Promise.resolve(hintMove(args[0] as string) as T);
    if (fn === 'advise') return Promise.resolve(adviseOnPosition(args[0] as string, args[1] as any) as T);
    if (fn === 'review') return Promise.resolve(reviewMove(args[0] as string, args[1] as number[]) as T);
    if (fn === 'reviewGame') return Promise.resolve(reviewGame(args[0] as any, args[1] as Side) as T);
    return Promise.resolve(analyzeGame(args[0] as any) as T);
  }
  if (!pool.length) for (let i = 0; i < POOL_SIZE; i++) pool.push(spawn());
  const slot = pool.reduce((a, b) => (b.busy < a.busy ? b : a));
  const id = nextId++;
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(id);
      slot.busy--;
      reject(new Error('The Automaton took too long to think.'));
    }, TIMEOUT_MS);
    pending.set(id, { resolve, reject, timer, slot });
    slot.busy++;
    slot.worker.postMessage({ id, fn, args });
  });
}

/** The Automaton's chosen move (as a path of squares), or null when it has no move. */
export const think = (fen: string, level: EngineLevel) => run<number[] | null>('best', [fen, level]);
export const hint = (fen: string) => run<{ move: Move; notation: string } | null>('hint', [fen]);
export const analyze = (moves: { fenBefore: string; path: number[] }[]) => run<ReturnType<typeof analyzeGame>>('analyze', [moves]);

/** The game coach (same worker pool). */
export const coach = {
  advise: (fen: string, opts: { suggestions: number }) => run<ReturnType<typeof adviseOnPosition>>('advise', [fen, opts]),
  review: (fenBefore: string, path: number[]) => run<ReturnType<typeof reviewMove>>('review', [fenBefore, path]),
  reviewGame: (moves: { fenBefore: string; path: number[]; ply: number }[], side: Side) => run<ReturnType<typeof reviewGame>>('reviewGame', [moves, side]),
};
