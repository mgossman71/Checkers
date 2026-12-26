# syntax=docker/dockerfile:1
# Node 24 LTS ships `node:sqlite` unflagged, so there is no native module to build.

# ---------- Install production deps (cached layer) ----------
FROM node:24-slim AS deps
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm install --omit=dev --no-audit --no-fund

# ---------- Compile TypeScript ----------
FROM node:24-slim AS build
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm install --no-audit --no-fund
COPY tsconfig.json ./
COPY src ./src
RUN npm run build

# ---------- Runtime ----------
FROM node:24-slim AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json ./
RUN mkdir -p /app/data && chown -R node:node /app
EXPOSE 8787
# Starts as root only to make sure the data volume belongs to `node` (a volume created by an
# older image may be owned by root), then drops privileges for the server itself.
CMD ["sh", "-c", "chown -R node:node /app/data && exec setpriv --reuid=node --regid=node --init-groups node --disable-warning=ExperimentalWarning dist/index.js"]
