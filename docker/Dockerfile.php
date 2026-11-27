FROM php:8.2-apache

RUN apt-get update && apt-get install -y --no-install-recommends libcurl4-openssl-dev && \
    docker-php-ext-install pdo_mysql curl && \
    a2enmod rewrite && \
    rm -rf /var/lib/apt/lists/*

ENV APACHE_DOCUMENT_ROOT=/var/www/html/services/php-api/public

RUN sed -ri -e 's!/var/www/html!${APACHE_DOCUMENT_ROOT}!g' /etc/apache2/sites-available/*.conf && \
    sed -ri -e 's!/var/www/!${APACHE_DOCUMENT_ROOT}!g' /etc/apache2/apache2.conf /etc/apache2/conf-available/*.conf

WORKDIR /var/www/html
COPY services/php-api /var/www/html/services/php-api

EXPOSE 80

