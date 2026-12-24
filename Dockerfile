# syntax=docker/dockerfile:1
# See docs/guide/running.md for volumes and configuration.

FROM node:26-slim AS build
RUN npm install --global pnpm@12.30.1
WORKDIR /src
COPY . .
RUN pnpm install --frozen-lockfile \
  && pnpm build \
  && pnpm --filter @repo/bot deploy --prod /out

FROM node:26-slim
# Claude Code's tools expect git and ripgrep in the working directory.
RUN apt-get update \
  && apt-get install --yes --no-install-recommends git ripgrep ca-certificates \
  && rm -rf /var/lib/apt/lists/* \
  && useradd --create-home --uid 1001 bot \
  && mkdir -p /data /config /home/bot/.claude /home/bot/projects /home/bot/chat-sandbox \
  && chown -R bot:bot /data /home/bot
WORKDIR /app
COPY --from=build --chown=bot:bot /out /app
USER bot
ENV NODE_ENV=production \
  BRIDGE_CONFIG=/config/config.yaml \
  BRIDGE_DATA_DIR=/data \
  BRIDGE_HEALTH_PORT=8080
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s \
  CMD ["node", "-e", "fetch('http://127.0.0.1:8080/healthz').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
STOPSIGNAL SIGTERM
CMD ["node", "--enable-source-maps", "dist/index.js"]
