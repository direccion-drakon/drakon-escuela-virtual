#!/bin/sh
# Ejecutar desde la raíz del sitio antes de publicar. Los archivos PDF privados no se copian.
set -eu
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
base=vendor/pdfjs-4.10.38
curl -fsSL https://registry.npmjs.org/pdfjs-dist/-/pdfjs-dist-4.10.38.tgz -o "$tmp/pdf.tgz"
test "sha512-$(openssl dgst -sha512 -binary "$tmp/pdf.tgz" | openssl base64 -A)" = 'sha512-/Y3fcFrXEAsMjJXeL9J8+ZG9U01LbuWaYypvDW2ycW1jL269L3js3DVBjDJ0Up9Np1uqDXsDrRihHANhZOlwdQ=='
tar -xzf "$tmp/pdf.tgz" -C "$tmp" package/legacy/build/pdf.min.mjs package/legacy/build/pdf.worker.min.mjs package/standard_fonts package/LICENSE
mkdir -p "$base/standard_fonts"
cp "$tmp"/package/legacy/build/*.mjs "$base/"
cp "$tmp"/package/standard_fonts/* "$base/standard_fonts/"
cp "$tmp/package/LICENSE" "$base/LICENSE.txt"
