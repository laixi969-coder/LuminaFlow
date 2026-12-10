#!/bin/sh
set -eu
service=${1:-}
version=${2:-}
case "$service" in product|operations|ledger) ;; *) echo 'Usage: activate.sh product|operations|ledger VERSION' >&2; exit 2;; esac
case "$version" in ""|.*|*[!a-zA-Z0-9._-]*) echo 'Invalid release version' >&2; exit 2;; esac
root=/srv/luminaflow
release="$root/releases/$service/$version"
test -f "$release/start.cjs"
node -e 'const m=require(process.argv[1]);if(m.service!==process.argv[2]||m.version!==process.argv[3])process.exit(1)' "$release/release.json" "$service" "$version"
mkdir -p "$root/current"
# Serialize activations of this service only. Data and the other services live outside the release.
exec 9>"$root/current/.$service.lock"
flock 9
link="$root/current/.$service.$$"
trap 'rm -f "$link"' EXIT
ln -s "$release" "$link"
mv -Tf "$link" "$root/current/$service"
systemctl restart "luminaflow@$service.service"
