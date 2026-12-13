#!/bin/sh
set -eu
cd -- "$(dirname -- "$0")/../.."
set -C
while IFS= read -r line; do
    case "$line" in
        *PASSWORD=) printf '%s%s\n' "$line" "$(openssl rand -hex 32)" ;;
        *) printf '%s\n' "$line" ;;
    esac
done < .env.example > .env
printf 'Created .env with random local credentials.\n'
