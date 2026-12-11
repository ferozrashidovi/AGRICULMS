#!/bin/sh
set -eu

: "${APP_KEY:?Set the Laravel APP_KEY in the service variables}"
: "${DB_URL:?Set DB_URL to the private PostgreSQL DATABASE_URL}"

test -s /app/frontend/index.html
php artisan agriculms:migrate --no-interaction
php artisan agriculms:public-demo --no-interaction
php artisan agriculms:admin-demo --no-interaction
php artisan config:cache --no-interaction

exec frankenphp run --config /etc/caddy/Caddyfile --adapter caddyfile
