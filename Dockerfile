# Render（Docker の Web サービス）で動かすためのイメージ。手元でも docker build で同じ環境を作れる
FROM php:8.5.12-apache

# PostgreSQL へ接続する拡張（pdo_pgsql）を入れる
RUN apt-get update \
    && apt-get install -y --no-install-recommends libpq-dev unzip \
    && docker-php-ext-install pdo_pgsql \
    && apt-get purge -y --auto-remove libpq-dev \
    && apt-get install -y --no-install-recommends libpq5 \
    && rm -rf /var/lib/apt/lists/*

# PHP の設定（アップロード上限・タイムゾーン・エラーを画面に出さない）
RUN cp "$PHP_INI_DIR/php.ini-production" "$PHP_INI_DIR/php.ini"
COPY docker/php.ini "$PHP_INI_DIR/conf.d/zz-app.ini"

# Apache：public/ だけを公開し、すべての応答に保護ヘッダーを付ける。ポートは Render の PORT に合わせる
RUN a2enmod headers \
    && a2dissite 000-default \
    && : > /etc/apache2/ports.conf
COPY docker/apache.conf /etc/apache2/sites-available/app.conf
RUN a2ensite app

WORKDIR /var/www/html
COPY --from=composer:2 /usr/bin/composer /usr/local/bin/composer
COPY composer.json composer.lock ./
RUN COMPOSER_ALLOW_SUPERUSER=1 composer install --no-dev --prefer-dist --no-interaction --no-progress
COPY public ./public
COPY src ./src
COPY sql ./sql
COPY bin ./bin
# 開発用のメールログ（storage/mail.log）を書けるようにする。再起動で消える
RUN mkdir -p storage && chown www-data:www-data storage

ENV PORT=10000
EXPOSE 10000
