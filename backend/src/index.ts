import Fastify from 'fastify';
import { Server as SocketIOServer } from 'socket.io';
import { config } from './config.js';
import { migrate } from './db/migrate.js';
import { seed } from './db/seed.js';
import { getDb, closeDb } from './db/client.js';
import authPlugin from './plugins/auth.js';
import { authRoutes } from './routes/auth.js';
import { userRoutes } from './routes/users.js';
import { gameRoutes } from './routes/games.js';
import { inviteRoutes } from './routes/invites.js';
import { adminRoutes } from './routes/admin.js';
import { chatRoutes } from './routes/chat.js';
import { coachRoutes } from './routes/coach.js';
import { initSocket } from './realtime/socket.js';

async function main() {
  // Boot: schema + seed (idempotent).
  migrate();
  seed();

  const app = Fastify({ logger: { level: config.logLevel }, trustProxy: config.trustProxy });
  await app.register(authPlugin);
  // Populate req.user on every request (guarded routes also use requireAuth / requireAdmin).
  app.addHook('preHandler', app.authenticate);

  app.get('/health', async (_req, reply) => reply.send({ ok: true }));
  app.get('/api/health', async (_req, reply) => {
    const db = getDb();
    const users = db.prepare('SELECT COUNT(*) AS c FROM users').get<{ c: number }>()!.c;
    const games = db.prepare('SELECT COUNT(*) AS c FROM games').get<{ c: number }>()!.c;
    reply.send({ ok: true, users, games });
  });

  await app.register(authRoutes);
  await app.register(userRoutes);
  await app.register(gameRoutes);
  await app.register(inviteRoutes);
  await app.register(adminRoutes);
  await app.register(chatRoutes);
  await app.register(coachRoutes);

  app.setNotFoundHandler((req, reply) => {
    reply.code(404).send({ error: 'not found', path: req.url });
  });
  app.setErrorHandler((err, req, reply) => {
    req.log.error(err);
    reply.code(err.statusCode || 500).send({ error: err.message || 'server error' });
  });

  await app.listen({ port: config.port, host: '0.0.0.0' });

  // Attach socket.io to the same HTTP server Fastify uses, so REST and WebSocket share one port
  // (single origin behind nginx).
  const io = new SocketIOServer(app.server, {
    path: '/socket.io',
    cors: config.publicBaseUrl ? { origin: config.publicBaseUrl, credentials: true } : { origin: true, credentials: true },
    maxHttpBufferSize: 1e5,
    serveClient: false,
  });
  initSocket(io, app.log);

  const onShutdown = async (signal: string) => {
    app.log.info(`received ${signal}, shutting down`);
    try {
      io.close();
      await app.close();
      closeDb();
    } catch (e) {
      app.log.error(e as Error);
    } finally {
      process.exit(0);
    }
  };
  process.on('SIGTERM', () => onShutdown('SIGTERM'));
  process.on('SIGINT', () => onShutdown('SIGINT'));

  app.log.info(`Clocktower Checkers API + realtime ready on :${config.port}`);
}

main().catch((err) => {
  console.error('fatal boot error', err);
  process.exit(1);
});
