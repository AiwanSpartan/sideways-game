# Builds docs/demo.js. Needs: npm i three@0.188.0 esbuild (NODE_PATH pointing at them).
esbuild demo/drift.js --bundle --minify --format=esm --legal-comments=inline --outfile=docs/demo.js
