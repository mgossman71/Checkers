import { Link } from 'react-router-dom';
import { CogToken } from '../components/icons';
import { FlatBoard } from '../components/FlatBoard';
import { START_FEN } from '../lib/checkers';

const noop = () => {};

function Diagram({ fen, lastMove, hint, caption }: { fen: string; lastMove?: { path: number[]; captures: number[] }; hint?: number[]; caption: string }) {
  return (
    <figure className="space-y-2">
      <FlatBoard
        width={240}
        fen={fen}
        orientation="brass"
        movable={[]}
        selectedPath={[]}
        nextHops={{}}
        forced={[]}
        nudge={0}
        lastMove={lastMove ?? null}
        arrows={hint ? [{ path: hint, color: '#7fe0c4' }] : []}
        onSquareClick={noop}
        onDragStart={noop}
        onDrop={noop}
      />
      <figcaption className="text-[13px] text-muted text-center">{caption}</figcaption>
    </figure>
  );
}

const Section = ({ n, title, children }: { n: string; title: string; children: React.ReactNode }) => (
  <section className="card p-5 sm:p-6">
    <div className="flex items-baseline gap-3">
      <span className="font-deco text-gold text-2xl">{n}</span>
      <h2 className="font-display text-xl text-ink">{title}</h2>
    </div>
    <div className="mt-3 space-y-3 text-ink2 text-[16.5px] leading-relaxed">{children}</div>
  </section>
);

/** How to play: American checkers (English draughts) in plain words, with board diagrams. */
export function Rules() {
  return (
    <div className="space-y-5 animate-fade-up max-w-4xl">
      <div>
        <div className="font-display text-[12px] uppercase tracking-[0.28em] text-gold/90">The workshop manual</div>
        <h1 className="font-display text-3xl sm:text-4xl tracking-wide text-ink mt-1">How to play checkers</h1>
        <p className="text-muted mt-1 text-lg">American rules (also called English draughts): an 8×8 board, twelve pieces each, no flying kings.</p>
      </div>

      <Section n="I" title="The two factions">
        <div className="grid sm:grid-cols-[1fr_auto] gap-5 items-start">
          <div className="space-y-3">
            <p className="flex items-center gap-3">
              <CogToken side="brass" size={40} />
              <span>
                <b className="text-ink">The Cog Crew</b> fights with fine-toothed brass gears. They always <b className="text-ink">move first</b>.
              </span>
            </p>
            <p className="flex items-center gap-3">
              <CogToken side="iron" size={40} />
              <span>
                <b className="text-ink">The Iron Legion</b> answers with riveted iron cogs.
              </span>
            </p>
            <p>
              Pieces only ever stand on the dark walnut squares. Each side starts with twelve pieces on the three rows nearest them. The small engraved numbers (1–32) name the
              squares, so a move like <span className="font-mono text-ink">11-15</span> means "from square 11 to square 15".
            </p>
          </div>
          <Diagram fen={START_FEN} caption="The opening position, seen from the Cog Crew's side" />
        </div>
      </Section>

      <Section n="II" title="Moving">
        <p>
          On your turn, move one piece <b className="text-ink">one square diagonally forward</b> onto an empty dark square. Ordinary pieces ("men") never move backwards.
        </p>
        <p>To move, click a piece and then the square it should go to, or drag it there.</p>
      </Section>

      <Section n="III" title="Capturing (jumping)">
        <div className="grid sm:grid-cols-[1fr_auto] gap-5 items-start">
          <div className="space-y-3">
            <p>
              If an enemy piece is diagonally in front of yours and the square beyond it is empty, you capture it by <b className="text-ink">jumping over it</b>. The jumped piece is
              removed, with a satisfying hiss of steam.
            </p>
            <p>
              <b className="text-ink">Capturing is compulsory.</b> If you can jump, you must. When several captures are possible you may choose which one; the pieces that can capture
              glow with a copper ring.
            </p>
            <p>
              <b className="text-ink">Multi-jumps:</b> after a jump, if the same piece can jump again, it must keep going in the same move. Click each landing square in turn, or just
              click the final square when there's only one way to get there. Notation uses an x: <span className="font-mono text-ink">14x23x32</span>.
            </p>
          </div>
          <Diagram fen="B:B14:I18,27" lastMove={{ path: [14, 23, 32], captures: [18, 27] }} hint={[14, 23, 32]} caption="A double jump: 14x23x32 takes two Iron pieces" />
        </div>
      </Section>

      <Section n="IV" title="Kings">
        <p>
          A man that reaches the far row is <b className="text-ink">crowned</b>: a second token drops on top with a crown. Kings move and capture diagonally{' '}
          <b className="text-ink">forwards and backwards</b>, still one square at a time (or a jump).
        </p>
        <p>Reaching the far row ends the move, even in the middle of a multi-jump.</p>
        <p className="flex items-center gap-3">
          <CogToken side="brass" king size={40} />
          <CogToken side="iron" king size={40} />
          <span className="text-muted text-[15px]">Crowned pieces from each side.</span>
        </p>
      </Section>

      <Section n="V" title="Winning and drawing">
        <ul className="list-disc pl-5 space-y-1.5">
          <li>
            You <b className="text-ink">win</b> when your opponent cannot move: every piece is captured or blocked.
          </li>
          <li>You also win if your opponent resigns or runs out of time.</li>
          <li>
            The game is a <b className="text-ink">draw</b> by agreement, when the same position appears three times, or after forty moves each with no capture and no man moving (the
            forty-move rule).
          </li>
        </ul>
      </Section>

      <Section n="VI" title="A few tips from the Engineers">
        <ul className="list-disc pl-5 space-y-1.5">
          <li>Keep your back row filled for as long as you can: it stops the enemy from crowning cheaply.</li>
          <li>The centre squares (14, 15, 18, 19) are worth fighting for.</li>
          <li>Because captures are forced, you can offer a piece to drag an enemy piece where you want it, then jump two back.</li>
          <li>When you're ahead, trade pieces: a 3-against-2 ending is much easier to win than 9-against-8.</li>
          <li>Pieces on the side edges can't be jumped, but they also control fewer squares.</li>
        </ul>
        <div className="pt-2">
          <Link to="/lobby" className="btn btn-primary">
            Try it against the Apprentice
          </Link>
        </div>
      </Section>
    </div>
  );
}
