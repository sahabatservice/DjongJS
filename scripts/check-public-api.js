import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const packageJson = JSON.parse(
  fs.readFileSync(path.join(root, 'package.json'), 'utf8').replace(/^\uFEFF/, ''),
);

const entryPoints = [
  ['.', './src/index.js'],
  ['./ui', './src/ui/index.js'],
  ['./client', './src/ui/client.js'],
];

let failed = false;

for (const [name, target] of entryPoints) {
  if (packageJson.exports?.[name] !== target) {
    process.stderr.write(`Public export mismatch: ${name} must resolve to ${target}\n`);
    failed = true;
  }

  const absoluteTarget = path.join(root, target);
  if (!fs.existsSync(absoluteTarget)) {
    process.stderr.write(`Missing public entry point: ${name} -> ${target}\n`);
    failed = true;
  }
}

for (const target of Object.values(packageJson.exports ?? {})) {
  if (typeof target === 'string' && !fs.existsSync(path.join(root, target))) {
    process.stderr.write(`Missing package export target: ${target}\n`);
    failed = true;
  }
}

if (!fs.existsSync(path.join(root, 'bin/djong.js'))) {
  process.stderr.write('Missing stable djong CLI entry point: bin/djong.js\n');
  failed = true;
}

if (packageJson.bin?.djong !== './bin/djong.js') {
  process.stderr.write('Public CLI mismatch: package.json bin.djong must be ./bin/djong.js\n');
  failed = true;
}

let packageEntry = null;
for (const [name, target] of entryPoints) {
  if (name === '.' || name === './ui') {
    try {
      const module = await import(pathToFileURL(path.join(root, target)).href);
      if (name === '.') packageEntry = module;
    } catch (error) {
      process.stderr.write(`Cannot load public entry point ${name}: ${error.message}\n`);
      failed = true;
    }
  }
}

if (packageEntry && packageEntry.DJONG_VERSION !== packageJson.version) {
  process.stderr.write(
    `Framework version mismatch: package.json ${packageJson.version} != DJONG_VERSION ${packageEntry.DJONG_VERSION}\n`
  );
  failed = true;
}

if (failed) {
  process.exitCode = 1;
} else {
  console.log('Public entry points and CLI targets are valid.');
}
