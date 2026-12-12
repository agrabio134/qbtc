set -e
mkdir -p public
cp node_modules/three/build/three.min.js public/three.min.js
cp node_modules/@fontsource/michroma/files/michroma-latin-400-normal.woff2 public/michroma.woff2
cp node_modules/@fontsource-variable/host-grotesk/files/host-grotesk-latin-wght-normal.woff2 public/host.woff2
cp index.html public/index.html
