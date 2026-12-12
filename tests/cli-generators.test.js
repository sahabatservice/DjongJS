import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const CLI = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../bin/djong.js');

describe('DjongJS CLI make:* generators', () => {
  const dirs = [];

  afterEach(() => {
    while (dirs.length) fs.rmSync(dirs.pop(), { recursive: true, force: true });
  });

  function run(cwd, ...args) {
    return spawnSync(process.execPath, [CLI, ...args], { cwd, encoding: 'utf8' });
  }

  it('generates model, controller, view, and module files and refuses to overwrite', () => {
    const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'djong-gen-'));
    dirs.push(cwd);

    assert.equal(run(cwd, 'make:model', 'user').status, 0);
    assert.equal(run(cwd, 'make:controller', 'user').status, 0);
    assert.equal(run(cwd, 'make:view', 'home').status, 0);
    assert.equal(run(cwd, 'make:module', 'blog').status, 0);

    assert.ok(fs.existsSync(path.join(cwd, 'models', 'User.js')));
    assert.ok(fs.existsSync(path.join(cwd, 'controllers', 'UserController.js')));
    assert.ok(fs.existsSync(path.join(cwd, 'views', 'home.js')));
    assert.ok(fs.existsSync(path.join(cwd, 'modules', 'blog', 'index.js')));

    const again = run(cwd, 'make:model', 'user');
    assert.equal(again.status, 1);
    assert.ok(again.stderr.includes('Already exists'));
  });

  it('rejects invalid names and unknown generators', () => {
    const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'djong-gen-'));
    dirs.push(cwd);
    assert.equal(run(cwd, 'make:model', '../evil').status, 1);
    assert.equal(run(cwd, 'make:unknown', 'x').status, 1);
  });
});
