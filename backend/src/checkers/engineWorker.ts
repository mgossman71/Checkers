import { parentPort } from 'node:worker_threads';
import { analyzeGame, bestMove, hintMove, type EngineLevel } from './engine.js';
import { adviseOnPosition, reviewGame, reviewMove } from './coach.js';

/** Runs the Automaton's searches off the main thread so live games and clocks never stall. */
parentPort?.on('message', (msg: { id: number; fn: 'best' | 'hint' | 'analyze' | 'advise' | 'review' | 'reviewGame'; args: any[] }) => {
  try {
    let result: unknown;
    if (msg.fn === 'best') result = bestMove(msg.args[0] as string, msg.args[1] as EngineLevel)?.path ?? null;
    else if (msg.fn === 'hint') result = hintMove(msg.args[0] as string);
    else if (msg.fn === 'advise') result = adviseOnPosition(msg.args[0], msg.args[1]);
    else if (msg.fn === 'review') result = reviewMove(msg.args[0], msg.args[1]);
    else if (msg.fn === 'reviewGame') result = reviewGame(msg.args[0], msg.args[1]);
    else result = analyzeGame(msg.args[0]);
    parentPort!.postMessage({ id: msg.id, result });
  } catch (e: any) {
    parentPort!.postMessage({ id: msg.id, error: e?.message || 'engine failed' });
  }
});
