const fs = require("node:fs");
const path = require("node:path");

const sourceDirectory = path.join(__dirname, "..", "node_modules", "@lichess-org", "vosk-browser", "dist");
const destinationDirectory = path.join(__dirname, "..", "public");
fs.mkdirSync(destinationDirectory, { recursive: true });

for (const asset of ["vosk.worker.js", "vosk.wasm"]) {
  fs.copyFileSync(path.join(sourceDirectory, asset), path.join(destinationDirectory, asset));
}
