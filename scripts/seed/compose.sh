#!/bin/sh
# Compose の seed が起動する。API が表を用意してからサンプルをまとめて入れる。
set -eu
remaining=90
until wget -T 2 -q -O /dev/null http://api:8080/actuator/health; do
  remaining=$((remaining - 1))
  if [ "$remaining" -eq 0 ]; then
    echo "API の起動待ちが期限を超えた" >&2
    exit 1
  fi
  sleep 1
done
psql -v ON_ERROR_STOP=1 -X -q --single-transaction -f /seed/sample.sql
echo "サンプルの募集を入れた: http://localhost:${APP_PORT:-3000}/events/sample-full ・ sample-waitlist ・ sample-promoted"
