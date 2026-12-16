# API do Olho na Cheia (Node 22 + SQLite nativo, sem dependências npm em runtime)
FROM node:22-alpine

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=8787 \
    DB_PATH=/app/data/olhonacheia.db

WORKDIR /app
COPY package.json ./
COPY server ./server
COPY shared ./shared

# O entrypoint ajusta a permissão do volume (montado como root em vários provedores)
# e depois roda a API como o usuário sem privilégios `node`.
RUN mkdir -p /app/data && chown -R node:node /app/data
COPY --chmod=755 docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh

EXPOSE 8787
VOLUME ["/app/data"]

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
  CMD wget -qO- http://127.0.0.1:8787/api/health || exit 1

ENTRYPOINT ["docker-entrypoint.sh"]
CMD ["node", "server/index.js"]
