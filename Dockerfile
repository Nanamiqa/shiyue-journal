FROM node:22-bookworm-slim AS build

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:22-bookworm-slim AS runtime

RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates gosu sqlite3 \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000 DATA_DIR=/data BACKUP_DIR=/backups

RUN groupadd --gid 10001 shiyue \
  && useradd --uid 10001 --gid shiyue --shell /usr/sbin/nologin --create-home shiyue \
  && mkdir -p /data /backups \
  && chown -R shiyue:shiyue /data /backups

COPY --from=build /app/dist ./dist
COPY --from=build /app/self-host ./self-host
RUN chmod +x /app/self-host/docker-entrypoint.sh /app/self-host/backup.sh

EXPOSE 3000
ENTRYPOINT ["/app/self-host/docker-entrypoint.sh"]
CMD ["node", "self-host/server.mjs"]
