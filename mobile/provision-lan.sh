#!/bin/sh
# Provision on the Pi. Only the public certificate goes to the Android builder.
set -eu
umask 077
base="$HOME/.config/telemono/lan-mdns"
mkdir -p "$base"
cd "$base"
if [ ! -f server.pem ] && [ ! -f server.key ]; then
  openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes \
    -keyout server.key -out server.pem -days 365 -sha256 \
    -subj '/CN=Telemono LAN' -addext 'subjectAltName=DNS:lbzpi.local' \
    -addext 'basicConstraints=critical,CA:FALSE' -addext 'extendedKeyUsage=serverAuth'
fi
test -s server.key
openssl x509 -in server.pem -noout -checkhost lbzpi.local -checkend 86400
