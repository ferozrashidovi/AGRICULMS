FROM node:24-bookworm-slim AS frontend-build
WORKDIR /build/frontend

COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund

COPY frontend/ ./
ENV NEXT_TELEMETRY_DISABLED=1 \
    NEXT_PUBLIC_STATIC_EXPORT=1
RUN npm run build

FROM composer:2 AS composer-bin

FROM dunglas/frankenphp:1-php8.4-bookworm AS runtime
WORKDIR /app/backend

RUN install-php-extensions intl opcache pdo_pgsql zip
RUN cp "$PHP_INI_DIR/php.ini-production" "$PHP_INI_DIR/php.ini" \
    && setcap -r /usr/local/bin/frankenphp \
    && useradd --system --user-group --create-home agriculms \
    && mkdir -p /config/caddy /data/caddy \
    && chown agriculms:agriculms /app/backend /config/caddy /data/caddy

COPY --from=composer-bin /usr/bin/composer /usr/local/bin/composer
COPY --chown=agriculms:agriculms backend/composer.json backend/composer.lock ./

USER agriculms
RUN composer install --no-dev --no-interaction --no-progress --prefer-dist --no-autoloader --no-scripts

COPY --chown=agriculms:agriculms backend/ ./
RUN mkdir -p bootstrap/cache storage/app/private storage/app/public \
    storage/framework/cache/data storage/framework/sessions storage/framework/views storage/logs \
    && composer dump-autoload --no-dev --classmap-authoritative --no-interaction \
    && composer check-platform-reqs --no-dev

COPY --from=frontend-build /build/frontend/out/ /app/frontend/
COPY deploy/Caddyfile /etc/caddy/Caddyfile
COPY deploy/start.sh /usr/local/bin/agriculms-start

ENV APP_NAME=AGRICULMS \
    APP_ENV=production \
    APP_DEBUG=false \
    DB_CONNECTION=pgsql \
    DB_SSLMODE=require \
    SESSION_DRIVER=database \
    SESSION_COOKIE=agriculms_session \
    SESSION_SECURE_COOKIE=true \
    CACHE_STORE=database \
    LOG_CHANNEL=stderr \
    LOG_LEVEL=info

EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s \
    CMD curl -fsS --max-time 4 "http://127.0.0.1:${PORT:-8080}/up" > /dev/null
CMD ["sh", "/usr/local/bin/agriculms-start"]
