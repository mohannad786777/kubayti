#!/bin/sh
set -e
rm -rf _site; mkdir -p _site/_worker.js
unzip -q data.zip -d _site
cp src/engine.js src/mcp.js _site/_worker.js/; cp src/worker.js _site/_worker.js/index.js
