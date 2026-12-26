/**
 * Sanity checks for the checkers rules and the Automaton.
 *   npx tsx scripts/verify-rules.ts
 */
import { applyMove, findMove, legalMoves, notation, parseFen, startPosition, toFen, QUIET_PLY_LIMIT, isProgressMove, type Position } from '../src/checkers/rules.js';
import { bestMove, type EngineLevel } from '../src/checkers/engine.js';

let failures = 0;
function check(name: string, cond: boolean, detail = '') {
  if (cond) console.log(`  ✔ ${name}`);
  else {
    failures++;
    console.log(`  ✘ ${name} ${detail}`);
  }
}

function perft(pos: Position, depth: number): number {
  if (depth === 0) return 1;
  const moves = legalMoves(pos);
  if (depth === 1) return moves.length;
  let n = 0;
  for (const m of moves) n += perft(applyMove(pos, m), depth - 1);
  return n;
}

console.log('Move generation (perft from the opening, known English-draughts counts):');
const expected = [7, 49, 302, 1469, 7361, 36768, 179740];
expected.forEach((want, i) => {
  const got = perft(startPosition(), i + 1);
  check(`depth ${i + 1} = ${want}`, got === want, `(got ${got})`);
});

console.log('Rules:');
check('position string round-trips', toFen(parseFen(toFen(startPosition()))) === toFen(startPosition()));
{
  // Brass man on 14 can jump 18 → 23, then 27 → 32 (crowns on 32, move ends there).
  const pos = parseFen('B:B14:I18,27,31');
  const mv = legalMoves(pos);
  check('multi-jump found as one move', mv.length === 1 && notation(mv[0]) === '14x23x32', JSON.stringify(mv.map(notation)));
  check('crowning flagged', mv[0]?.crowned === true);
}
{
  // Crowning ends the move even if another jump would be available to a king.
  const pos = parseFen('B:B23:I27,26');
  const mv = legalMoves(pos);
  check('crowning ends the move', mv.some((m) => notation(m) === '23x32' && m.crowned), JSON.stringify(mv.map(notation)));
}
{
  // Capture is compulsory: Brass man on 9 could step, but the man on 15 must capture 19.
  const pos = parseFen('B:B9,15:I19');
  const mv = legalMoves(pos).map(notation);
  check('capture is compulsory', mv.length === 1 && mv[0] === '15x24', JSON.stringify(mv));
}
{
  // Men never capture backwards; kings do.
  const man = parseFen('B:B18:I14');
  check('men cannot capture backwards', legalMoves(man).every((m) => m.captures.length === 0));
  const king = parseFen('B:BK18:I14');
  check('kings capture backwards', legalMoves(king).some((m) => notation(m) === '18x9'), JSON.stringify(legalMoves(king).map(notation)));
}
{
  const pos = parseFen('I:B1:I32,K5');
  check('iron to move parses', pos.turn === 'iron' && pos.board[4]?.king === true);
  check('findMove rejects nonsense', findMove(startPosition(), [1, 2]) === null);
  check('findMove accepts 11-15', findMove(startPosition(), [11, 15]) !== null);
}
check('forty-move limit is 80 plies', QUIET_PLY_LIMIT === 80);
check('man moves are progress', isProgressMove(startPosition(), findMove(startPosition(), [11, 15])!));

console.log('Automaton (self-play):');
function play(brassLvl: EngineLevel, ironLvl: EngineLevel) {
  let pos = startPosition();
  let quiet = 0;
  for (let ply = 0; ply < 300; ply++) {
    const m = bestMove(toFen(pos), pos.turn === 'brass' ? brassLvl : ironLvl);
    if (!m) return pos.turn === 'brass' ? 'iron' : 'brass';
    quiet = isProgressMove(pos, m) ? 0 : quiet + 1;
    pos = applyMove(pos, m);
    if (quiet >= QUIET_PLY_LIMIT) return 'draw';
  }
  return 'draw';
}
let strongWins = 0;
let strongLosses = 0;
const t0 = Date.now();
for (let g = 0; g < 4; g++) {
  const r1 = play(3, 1);
  const r2 = play(1, 3);
  if (r1 === 'brass') strongWins++;
  if (r1 === 'iron') strongLosses++;
  if (r2 === 'iron') strongWins++;
  if (r2 === 'brass') strongLosses++;
}
console.log(`  Engineer vs Apprentice over 8 games: ${strongWins} wins, ${strongLosses} losses (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
check('stronger level beats the weakest most of the time', strongWins >= 6 && strongLosses <= 1);

const t1 = Date.now();
bestMove(toFen(startPosition()), 4);
const t4 = Date.now() - t1;
check(`Master move stays within its time budget (${t4}ms)`, t4 < 2500);

if (failures) {
  console.log(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log('\nAll checks passed');
