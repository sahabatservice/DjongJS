import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

describe('DjongJS VS Code editor integration', () => {
  it('provides an extension manifest and snippets', () => {
    const root = path.resolve(process.cwd());
    const manifestPath = path.join(root, 'editors/vscode/package.json');
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    const snippets = JSON.parse(
      fs.readFileSync(path.join(root, 'editors/vscode/snippets/javascript.json'), 'utf8')
    );

    assert.equal(manifest.name, 'djongjs-vscode');
    assert.ok(manifest.contributes.commands.some((command) => command.command === 'djongjs.doctor'));
    assert.ok(snippets['Djong App']);
    assert.ok(snippets['Djong RPC Action']);
    assert.ok(snippets['Djong Plugin']);
  });

  it('doctor supports machine-readable JSON output', () => {
    const result = spawnSync(
      process.execPath,
      ['./bin/djong.js', 'doctor', 'missing-app.js', '--json'],
      { cwd: process.cwd(), encoding: 'utf8' }
    );
    assert.equal(result.status, 0);
    const report = JSON.parse(result.stdout);
    assert.equal(report.ok, true);
    assert.ok(report.checks.some((check) => check.id === 'node-version'));
    assert.ok(report.checks.some((check) => check.id === 'app-load'));
  });
});
