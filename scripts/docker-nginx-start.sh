#!/bin/sh
set -eu

CONF_DIR="/etc/nginx/conf.d"
REALIP_CONF="$CONF_DIR/realip.conf"
mkdir -p "$CONF_DIR"

PROXIES="${TRUSTED_PROXIES:-}"
HEADER="${REAL_IP_HEADER:-X-Forwarded-For}"

# Validate header name to prevent config injection.
case "$HEADER" in
    *[!A-Za-z0-9-]*|"")
        echo "Invalid REAL_IP_HEADER: $HEADER" >&2
        exit 1
        ;;
esac

{
    echo "# Generated at container start from TRUSTED_PROXIES and REAL_IP_HEADER."
    written=0
    OLD_IFS="$IFS"
    IFS=","
    for raw in $PROXIES; do
        entry=$(printf '%s' "$raw" | tr -d '[:space:]')
        [ -z "$entry" ] && continue
        case "$entry" in
            *[!0-9A-Fa-f.:/]*)
                echo "Invalid TRUSTED_PROXIES entry: $entry" >&2
                exit 1
                ;;
        esac
        echo "set_real_ip_from $entry;"
        written=1
    done
    IFS="$OLD_IFS"

    if [ "$written" -eq 1 ]; then
        echo "real_ip_header $HEADER;"
        echo "real_ip_recursive on;"
    fi
} > "$REALIP_CONF"

exec nginx -g "daemon off;"
