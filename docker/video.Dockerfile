FROM debian:13-slim AS builder

ARG TARGETARCH
ARG NGINX_VERSION=1.30.9
ARG VOD_MODULE_VERSION=1.11.3
ARG LUA_NGINX_MODULE_VERSION=0.10.29R2
ARG LUA_RESTY_CORE_VERSION=0.1.32
ARG LUA_RESTY_LRUCACHE_VERSION=0.15
ARG LUAJIT_VERSION=2.1-20261117

RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    libaio-dev \
    libpcre2-dev \
    libssl-dev \
    libxml2-dev \
    zlib1g-dev \
    && rm -rf /var/lib/apt/lists/*

ENV LC_ALL=C.UTF-8
ENV LANG=C.UTF-8

WORKDIR /tmp

COPY docker/assets/nginx-${NGINX_VERSION}.tar.gz \
     docker/assets/nginx-vod-module-${VOD_MODULE_VERSION}.tar.gz \
     docker/assets/lua-nginx-module-${LUA_NGINX_MODULE_VERSION}.tar.gz \
     docker/assets/lua-resty-core-${LUA_RESTY_CORE_VERSION}.tar.gz \
     docker/assets/lua-resty-lrucache-${LUA_RESTY_LRUCACHE_VERSION}.tar.gz \
     docker/assets/luajit2-${LUAJIT_VERSION}.tar.gz \
     /tmp/

RUN mkdir -p nginx nginx-vod-module lua-nginx-module lua-resty-core lua-resty-lrucache luajit2 \
    && tar -xzf nginx-${NGINX_VERSION}.tar.gz --strip-components=1 -C nginx \
    && tar -xzf nginx-vod-module-${VOD_MODULE_VERSION}.tar.gz --strip-components=1 -C nginx-vod-module \
    && tar -xzf lua-nginx-module-${LUA_NGINX_MODULE_VERSION}.tar.gz --strip-components=1 -C lua-nginx-module \
    && tar -xzf lua-resty-core-${LUA_RESTY_CORE_VERSION}.tar.gz --strip-components=1 -C lua-resty-core \
    && tar -xzf lua-resty-lrucache-${LUA_RESTY_LRUCACHE_VERSION}.tar.gz --strip-components=1 -C lua-resty-lrucache \
    && tar -xzf luajit2-${LUAJIT_VERSION}.tar.gz --strip-components=1 -C luajit2

RUN make -C /tmp/luajit2 -j"$(nproc)" \
    && make -C /tmp/luajit2 install PREFIX=/usr/local

RUN mkdir -p /usr/local/openresty/luajit/share/lua/5.1/resty \
    /usr/local/openresty/luajit/share/lua/5.1/ngx \
    /usr/local/openresty/luajit/lib/lua/5.1 \
    && cp -r /tmp/lua-resty-core/lib/resty/* /usr/local/openresty/luajit/share/lua/5.1/resty/ \
    && cp -r /tmp/lua-resty-core/lib/ngx/* /usr/local/openresty/luajit/share/lua/5.1/ngx/ \
    && cp -r /tmp/lua-resty-lrucache/lib/resty/* /usr/local/openresty/luajit/share/lua/5.1/resty/

WORKDIR /tmp/nginx

ENV LUAJIT_LIB=/usr/local/lib
ENV LUAJIT_INC=/usr/local/include/luajit-2.1

RUN CC_OPT="-O3"; \
    if [ "$TARGETARCH" = "amd64" ]; then CC_OPT="-O3 -mpopcnt"; fi; \
    ./configure \
        --prefix=/etc/nginx \
        --conf-path=/etc/nginx/nginx.conf \
        --error-log-path=/var/log/nginx/error.log \
        --http-log-path=/var/log/nginx/access.log \
        --pid-path=/var/run/nginx.pid \
        --sbin-path=/usr/sbin/nginx \
        --modules-path=/etc/nginx/modules \
        --with-http_ssl_module \
        --with-http_v2_module \
        --with-http_stub_status_module \
        --with-http_realip_module \
        --with-http_auth_request_module \
        --with-file-aio \
        --with-threads \
        --with-stream \
        --with-cc-opt="$CC_OPT" \
        --add-dynamic-module=/tmp/lua-nginx-module \
        --add-module=/tmp/nginx-vod-module \
    && make -j"$(nproc)" \
    && make install

FROM debian:13-slim

COPY --from=builder /etc/nginx /etc/nginx
COPY --from=builder /usr/sbin/nginx /usr/sbin/nginx
COPY --from=builder /usr/local/lib/libluajit-5.1.so.2 /usr/local/lib/
COPY --from=builder /usr/local/openresty /usr/local/openresty
COPY docker/nginx.conf /etc/nginx/nginx.conf
COPY scripts/docker-nginx-start.sh /docker-nginx-start.sh

RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates \
    curl \
    libaio1t64 \
    libpcre2-8-0 \
    libssl3t64 \
    libxml2 \
    zlib1g \
    && rm -rf /var/lib/apt/lists/* \
    && ldconfig \
    && mkdir -p /etc/nginx/conf.d \
    && touch /etc/nginx/conf.d/realip.conf \
    && chmod 644 /etc/nginx/nginx.conf /etc/nginx/conf.d/realip.conf \
    && chmod 755 /docker-nginx-start.sh

RUN echo "* soft nofile 65535" >> /etc/security/limits.conf \
    && echo "* hard nofile 65535" >> /etc/security/limits.conf \
    && echo "session required pam_limits.so" >> /etc/pam.d/common-session

RUN mkdir -p /var/log/nginx /var/cache/nginx /var/run \
    && touch /var/run/nginx.pid \
    && chown -R nobody:nogroup /var/log/nginx /var/cache/nginx /var/run/nginx.pid

RUN nginx -V

HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
    CMD curl -f http://localhost:80/ || exit 1

CMD ["sh", "/docker-nginx-start.sh"]
