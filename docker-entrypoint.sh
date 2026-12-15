#!/bin/sh
set -e
# Volumes costumam ser montados como root: ajusta a permissão e roda a API sem privilégios.
if [ "$(id -u)" = "0" ]; then
  mkdir -p /app/data
  chown -R node:node /app/data
  exec su node -s /bin/sh -c 'exec "$0" "$@"' -- "$@"
fi
exec "$@"
