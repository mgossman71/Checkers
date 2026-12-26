# Clocktower Checkers

A visually rich, interactive online checkers hall for you and your friends, built for self-hosting on your own network. Play on a brass-and-walnut board on a workbench high inside a Victorian clocktower, challenge your friends or the built-in Automaton engine, get ranked with Elo, and chat in the workshop.

It is the checkers companion to [ChessHall](https://github.com/mgossman71/ChessGame) and shares its architecture (Fastify + Socket.IO + SQLite backend, React + three.js frontend, one-command Docker deploy) with its own theme.

![The 3D workbench: a crowned Cog Crew king on the far row, captured pieces stacked beside the board, gear trains turning behind](docs/screenshots/workbench-3d.jpg)

| The coach drawing its suggested moves | Coach feedback on the flat board |
| --- | --- |
| ![Show moves level: arrows on the 3D board and the coach's reasons](docs/screenshots/coach-show-moves.jpg) | ![A move graded as a mistake, with a mini board of the better move](docs/screenshots/coach-feedback-flat.jpg) |
| **The lobby** | **Post-game coach review** |
| ![Lobby: play the Automaton or challenge a friend](docs/screenshots/lobby.jpg) | ![Accuracy, mistake counts and turning points](docs/screenshots/coach-review.jpg) |

## Theme

**Steampunk clocktower.** Every page sits inside the tower, looking at the back of its great dial with daylight pouring through the glass. The numerals are mirrored and the hands show the real time, a pendulum swings in front of the glass, gear trains turn in the shadows, and steam and dust drift through the light. Two factions meet on the board:

- **Cog Crew** (brass): fine-toothed brass gear tokens with copper hubs. They always move first.
- **Iron Legion** (iron): chunky blackened-steel cogs with rivets and a hex nut.

## Features

- **3D workbench.** The board is a real-time three.js scene: procedurally machined gear tokens (real extruded teeth, bevels, rivets), a riveted brass-and-walnut board, and gear trains turning in a slot at the back of the bench. A copper steam pipe has a trembling pressure gauge and a valve that lets off steam. The bench also holds a mantel clock, an oil lamp with a flickering flame, a magnifying glass, a brass compass, and an open pocket watch that keeps real time. Pieces hop square by square along multi-jumps, captured pieces vanish in a puff of steam and are stacked beside the board, and a crowned man gets a second token dropped on top with a spinning crown. Orbit and zoom the camera, click or drag to move. A **Flat view** switches to a top-down board (the default on phones, and automatic without WebGL).
- **Proper checkers rules.** American checkers / English draughts: compulsory captures, multi-jumps (entered hop by hop, or by clicking the final square), crowning ends the move, kings move both ways. Draws by agreement, threefold repetition and the forty-move rule. The pieces that must capture glow copper.
- **Realtime and server-authoritative.** WebSocket (Socket.IO). Every move is validated on the server and acknowledged; clients can't cheat. Games survive connection drops and server restarts: clients rejoin automatically and resync position and clocks.
- **Real clocks.** Blitz 5+3, rapid 15+10 or casual untimed. Clocks start after the first move, and the server flags a player the moment their time runs out.
- **The Automaton.** A pure-JS negamax + alpha-beta engine with iterative deepening and a capture extension, four strengths from Apprentice to Master. It runs on worker threads so live games never stall. Hints are available in games against it.
- **Game coach.** An admin switches it on per player (a handicap for newer players). Players choose how much help they get: move grading, warnings about pieces that can be jumped, or the coach's suggested moves drawn as arrows. It works in every game, rated ones included, and reviews any finished game. See [Game coach](#game-coach).
- **Post-game review.** Replay any game with a move scrubber (arrow keys work). The Automaton marks inaccuracies, mistakes and blunders, and gives each side an accuracy score. Copy the game as PDN.
- **Rankings and progress.** Per-time-control Elo, a leaderboard, rating sparklines, W/L/D record and achievements.
- **Accounts managed in the app.** A first-run setup screen creates the first admin. Admins add, edit, promote/demote, deactivate and delete users, with guard rails so nobody locks themselves out. JWT in an httpOnly cookie, bcrypt passwords, optional invite codes.
- **Lobby chat.** A group **Workshop** room and 1-on-1 direct messages with unread badges, plus private table talk inside each game.
- **Mobile friendly.** Phone menu, flat board by default with big squares to tap, the coach under the board, full-screen chat ([screenshot](docs/screenshots/mobile.jpg)).
- **Who's online.** Only counts players actively using the game (tab visible, used in the last 10 minutes).
- **Sound.** Clockwork ticks, metal clanks with a steam hiss, a bell chime on crowning, all synthesised with WebAudio, so there are no sound files.

## Quick start (Docker)

```bash
cp .env.example .env
# Edit .env: set JWT_SECRET to a long random string:  openssl rand -hex 32
docker compose up --build -d
# Visit http://localhost:3900  (or whatever HTTP_PORT is in .env; 8080 if unset)
```

On first run, the setup screen asks you to create the admin account. Friends on the same network can join at `http://<your-LAN-IP>:<HTTP_PORT>`.

Games, accounts and ratings live in the `checkersgame-data` volume and survive rebuilds and restarts. The backend container starts as root only long enough to make that volume writable, then runs the server as the unprivileged `node` user.

## Running without Docker (development)

Requires Node 22.13 or newer (Node 24 LTS recommended). The database is Node's built-in `node:sqlite`, so there is no native module to compile.

```bash
cd backend
npm install
JWT_SECRET=dev DB_PATH=./data/checkersgame.sqlite npm run dev   # http://localhost:8787

cd frontend
npm install
npm run dev                                                      # http://localhost:5173 (proxies /api and /socket.io)
```

## Testing

```bash
cd backend
npx tsc -p tsconfig.json --noEmit
npm run verify      # move-generation perft vs. the published English-draughts counts, rule cases, engine self-play

cd frontend
npm run build       # type-check + production build
```

## Project layout

```
docker-compose.yml            # backend + frontend + named volume
.env.example                  # configuration template

backend/
  Dockerfile                  # node:24 multi-stage build
  scripts/verify-rules.ts     # rules + engine checks
  src/
    index.ts                  # Fastify + Socket.IO bootstrap (migrate + seed on boot)
    checkers/
      rules.ts                # board, move generation, multi-jumps, crowning (shared with the frontend)
      engine.ts               # the Automaton: negamax, alpha-beta, iterative deepening, game review
      coach.ts                # the game coach: advice, move grading, game review
      engineWorker.ts         # worker-thread entry
      elo.ts
    db/                       # node:sqlite client, schema, seed (achievements), row mappers
    auth/, plugins/auth.ts    # bcrypt, JWT cookies, requireAuth / requireAdmin
    routes/                   # auth (+ first-run setup), users, games, invites, admin, chat, coach
    realtime/socket.ts        # presence, challenges, moves (acked), clocks/flag timers, draws, rematches, chat
    services/                 # games (authoritative game state, Elo, achievements), engine pool, chat

frontend/
  Dockerfile, nginx.conf      # vite build -> nginx (serves the SPA, proxies /api and /socket.io)
  src/
    components/
      Board.tsx               # move entry (click/drag, multi-jumps, forced captures), 3D/flat switch
      FlatBoard.tsx           # top-down board
      board3d/Workshop.tsx    # the 3D workbench scene
      board3d/pieces.ts       # procedural gear tokens, crowns, textures
      CoachPanel.tsx          # the coach panel + useCoach hook (advice, grading, board overlays)
      ClockBackdrop.tsx       # the clocktower backdrop
      ChatDock, TopBar, Toaster, InviteModal, Confetti, icons
    pages/                    # Setup, Login, Register, Lobby, Game, Rules, Leaderboard, History, Replay, Profile, AdminUsers
    lib/checkers.ts           # copy of backend/src/checkers/rules.ts
  public/                     # 3D models, textures, HDRI, font (see credits)
```

## Game coach

An admin enables the coach per player from **Admin → Users** (the first admin has it on by default) and sets a starting level. Players then change the level from the coach panel next to the board:

| Level | What the coach does |
|---|---|
| Off | Stays quiet |
| Feedback | Grades each of your moves (best / good / inaccuracy / mistake / blunder), explains why, and shows the better move on a mini board. A hint button names the piece to move and what to look for. |
| Guided | Points the way without giving the move away: gold rings around the pieces worth moving, red rings on pieces that can be jumped, a "What to look for" hint (e.g. *A multi-jump is available*, *Look for a sacrifice: give one piece so you can jump back more*), warnings about enemy multi-jumps and men about to crown, and the evaluation. A button reveals the best move if you're stuck. |
| Show moves | Also draws the coach's top moves as arrows on the board, with a reason for each. |

It knows checkers ideas: forced captures and which jump to choose, multi-jumps, two-for-one shots, crowning races, the back-row "bridge" (1 and 3 for Brass, 30 and 32 for Iron), and trading down when ahead. It works in every game, including rated games between players, so an admin can use it to even out games between new and seasoned players. After any game the coach also offers a review: your accuracy, mistake counts, and the turning points with better moves. It runs on the Automaton's worker threads, so live games and clocks never stall.

## Configuration (.env)

| Var | Purpose |
|-----|---------|
| `JWT_SECRET` | Signs session cookies. Set a long random string |
| `ALLOW_OPEN_REGISTRATION` | `false` (default) requires an invite code to register |
| `HTTP_PORT` | Host port to publish |
| `TRUST_PROXY`, `COOKIE_SECURE` | Set to `true` when you put HTTPS behind a reverse proxy |
| `PUBLIC_BASE_URL` | Your public origin once HTTPS is in front (enables strict CORS) |
| `DB_PATH` | SQLite path inside the backend container |

## Roadmap

- **Lessons & puzzles.** Teach checkers strategy with interactive exercises.
- **Spectator mode.** Sockets already use per-game rooms, and admins can already open any game.
- **HTTPS + public access.** Set `TRUST_PROXY=true`, `COOKIE_SECURE=true`, `PUBLIC_BASE_URL=...`.
- **Postgres.** All SQL sits behind a small repository layer.

## Art & asset credits

| Asset | Source | License |
| --- | --- | --- |
| Pocket watch, mantel clock, oil lamp, magnifying glass, compass, oil can (`frontend/public/models/`) | [Poly Haven](https://polyhaven.com/models) | CC0 |
| Smoked walnut, worn wood, leather and metal plate textures; `industrial_wooden_attic` HDRI (`frontend/public/textures/`) | [Poly Haven](https://polyhaven.com/textures) | CC0 |
| Cinzel font (`frontend/public/fonts/`) | [Google Fonts](https://fonts.google.com/specimen/Cinzel) | SIL OFL 1.1 |

Everything else (the pieces, board, gears, backdrop, icons and sounds) is generated in code.
