#!/usr/bin/env node
/**
 * DjongJS CLI executable (`djong`).
 * Handles project scaffolding, dev/prod server launching, route/type inspection,
 * code generators (`make:*`), diagnostics, secret generation, and test running.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawn } from 'node:child_process';

const args = process.argv.slice(2);
const cmd = args[0];
const target = args[1] || 'app.js';

/**
 * Prints CLI usage help and available subcommands to stdout.
 */
function printHelp() {
  console.log(`
DjongJS CLI v0.3.0 — Zero-Dependency Full-Stack Framework

Usage:
  djong create <dir>          Scaffold a new DjongJS project
  djong dev <entry.js>        Start dev server with hot file watching
  djong start <entry.js>      Start production server
  djong routes <entry.js>     Inspect registered routes, RPC actions, and crons
  djong codegen <entry.js>    Generate djong.d.ts TypeScript definitions from RPC actions
  djong make:route <name>     Generate a new route file in ./routes/
  djong make:model <name>     Generate a SQLite model in ./models/
  djong make:controller <n>   Generate a REST controller in ./controllers/
  djong make:view <name>      Generate an XSS-safe view in ./views/
  djong make:module <name>    Generate a self-contained plug/unplug module in ./modules/
  djong make:middleware <n>   Generate a new middleware in ./middlewares/
  djong make:plugin <name>    Generate a new reusable plugin in ./plugins/
  djong make:test <name>      Generate a new test file in ./tests/
  djong build:docs            Build static GitHub Pages docs & playground into ./dist-site
  djong benchmark [requests]  Run an in-process HTTP benchmark and memory check
  djong secret [bytes]        Generate a cryptographically secure hex secret for DJONG_SECRET
  djong doctor [entry.js]     Run pre-flight environment, security, and app checks
  djong info                  Show DjongJS, Node.js, OS, and hardware diagnostics
  djong test                  Run test suite with Node's native test runner
`);
}

if (!cmd || cmd === '--help' || cmd === '-h') {
  printHelp();
  process.exit(0);
}

if (cmd === 'create') {
  const dirName = args[1] || 'my-djong-app';
  const dest = path.resolve(process.cwd(), dirName);
  if (fs.existsSync(dest)) {
    console.error(`Directory "${dirName}" already exists.`);
    process.exit(1);
  }
  fs.mkdirSync(path.join(dest, 'routes'), { recursive: true });
  fs.writeFileSync(
    path.join(dest, 'package.json'),
    JSON.stringify(
      {
        name: path.basename(dest),
        version: '0.1.0',
        type: 'module',
        scripts: {
          dev: 'node --watch app.js',
          start: 'node app.js',
        },
        dependencies: {
          djongjs: '^0.3.0',
        },
      },
      null,
      2
    )
  );
  fs.writeFileSync(
    path.join(dest, 'app.js'),
    `import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from 'djongjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const app = createApp({ name: '${path.basename(dest)}' });

await app.useDefaults();
await app.loadRoutes(path.join(__dirname, 'routes'));

if (process.env.DJONG_INSPECT_ONLY !== '1') {
  const info = await app.listen(Number(process.env.PORT || 3000));
  console.log(\`[DjongJS] Running at \${info.url}\`);
}
`
  );
  fs.writeFileSync(
    path.join(dest, 'routes', 'index.js'),
    `import { html } from 'djongjs';

export function GET(ctx) {
  ctx.page({
    title: 'Welcome to DjongJS',
    body: html\`<main><h1>Hello from DjongJS!</h1><p>Zero-dependency full-stack reactive JS.</p></main>\`,
  });
}
`
  );
  console.log(`Created DjongJS app in ${dest}`);
  process.exit(0);
}

if (cmd === 'dev') {
  const entryPath = path.resolve(process.cwd(), target);
  const child = spawn(process.execPath, ['--watch', entryPath], {
    stdio: 'inherit',
    env: { ...process.env, DJONG_ENV: 'development' },
  });
  child.on('exit', (code) => process.exit(code ?? 0));
} else if (cmd === 'start') {
  const entryPath = path.resolve(process.cwd(), target);
  const child = spawn(process.execPath, [entryPath], {
    stdio: 'inherit',
    env: { ...process.env, DJONG_ENV: 'production' },
  });
  child.on('exit', (code) => process.exit(code ?? 0));
} else if (cmd === 'routes') {
  // Prevent the target entry file from binding an HTTP port during static inspection
  process.env.DJONG_INSPECT_ONLY = '1';
  const entryPath = path.resolve(process.cwd(), target);
  // Convert to file:// URL so Windows paths resolve cleanly under ESM dynamic import
  const mod = await import(pathToFileURL(entryPath).href);
  const app = mod.app || mod.default;
  if (!app || typeof app.inspect !== 'function') {
    console.error(`Entry "${target}" must export "app" or default DjongApp instance.`);
    process.exit(1);
  }
  const info = app.inspect();
  console.log(`\n[DjongJS] ${info.name}`);
  console.log('\nRoutes:');
  for (const r of info.routes) console.log(`  ${r.method.padEnd(7)} ${r.pattern}`);
  console.log('\nRPC Actions:');
  for (const a of info.actions) console.log(`  POST    /__djong/rpc/${a}`);
  console.log('\nCron Jobs:');
  if (info.crons.length === 0) console.log('  (none)');
  for (const c of info.crons) console.log(`  ${c.name.padEnd(16)} every ${c.interval}`);
  process.exit(0);
} else if (cmd === 'codegen') {
  // Suppress server startup while importing the app to extract RPC action schemas
  process.env.DJONG_INSPECT_ONLY = '1';
  const entryPath = path.resolve(process.cwd(), target);
  const mod = await import(pathToFileURL(entryPath).href);
  const app = mod.app || mod.default;
  if (!app || typeof app.generateTypes !== 'function') {
    console.error(`Entry "${target}" must export "app" or default DjongApp instance.`);
    process.exit(1);
  }
  const outPath = path.resolve(process.cwd(), args[2] || 'djong.d.ts');
  fs.writeFileSync(outPath, app.generateTypes(), 'utf8');
  console.log(`[DjongJS] Generated TypeScript types at ${outPath}`);
  process.exit(0);
} else if (cmd === 'benchmark') {
  const child = spawn(process.execPath, ['--expose-gc', './scripts/benchmark.js', target !== 'app.js' ? target : '5000'], {
    stdio: 'inherit',
  });
  child.on('exit', (code) => process.exit(code ?? 0));
} else if (cmd === 'test') {
  const testDir = path.resolve(process.cwd(), 'tests');
  const testFiles = fs.existsSync(testDir)
    ? fs
        .readdirSync(testDir)
        .filter((f) => f.endsWith('.test.js'))
        .map((f) => path.join(testDir, f))
    : [];
  if (testFiles.length === 0) {
    console.error('No *.test.js files found in ./tests');
    process.exit(1);
  }
  console.log(`[DjongJS] Running ${testFiles.length} test files...`);
  const child = spawn(process.execPath, ['--expose-gc', '--test', '--test-reporter=spec', ...testFiles], {
    stdio: 'inherit',
  });
  child.on('exit', (code) => process.exit(code ?? 0));
} else if (cmd === 'secret') {
  // Enforce a 16-byte (128-bit) minimum entropy floor for generated secrets
  const bytes = Math.max(16, Number(args[1]) || 32);
  console.log(crypto.randomBytes(bytes).toString('hex'));
  process.exit(0);
} else if (cmd === 'info') {
  console.log(`
DjongJS Environment Info:
  Node.js   : ${process.version}
  OS / Arch : ${os.platform()} ${os.release()} (${os.arch()})
  CPUs      : ${os.cpus().length}
  CWD       : ${process.cwd()}
`);
  process.exit(0);
} else if (cmd === 'build:docs') {
  const scriptPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../scripts/build-pages.js');
  await import(pathToFileURL(scriptPath).href);
  process.exit(0);
} else if (cmd === 'doctor') {
  const major = Number(process.versions.node.split('.')[0]);
  const json = args.includes('--json');
  const checks = [
    {
      id: 'node-version',
      status: major >= 22 ? 'pass' : 'fail',
      message: `Node.js >= 22 (${process.version})`,
    },
  ];
  if (!json) console.log('[DjongJS Doctor]');
  if (!json) console.log(`  [${major >= 22 ? 'PASS' : 'FAIL'}] Node.js >= 22 (${process.version})`);
  const hasSecret = Boolean(process.env.DJONG_SECRET);
  checks.push({
    id: 'production-secret',
    status: hasSecret ? 'pass' : 'warn',
    message: hasSecret ? 'DJONG_SECRET is set' : 'DJONG_SECRET is not set (required in production)',
  });
  if (!json) console.log(`  [${hasSecret ? 'PASS' : 'WARN'}] DJONG_SECRET ${hasSecret ? 'is set' : 'is not set (required in production)'}`);
  const entryPath = path.resolve(process.cwd(), target);
  if (fs.existsSync(entryPath)) {
    process.env.DJONG_INSPECT_ONLY = '1';
    try {
      const mod = await import(pathToFileURL(entryPath).href);
      const app = mod.app || mod.default;
      if (app && typeof app.inspect === 'function') {
        const info = app.inspect();
        const message = `Loaded "${info.name}" (${info.routes.length} routes, ${info.actions.length} RPC actions, ${info.plugins.length} plugins)`;
        checks.push({ id: 'app-load', status: 'pass', message });
        if (!json) console.log(`  [PASS] ${message}`);
      } else {
        checks.push({ id: 'app-load', status: 'fail', message: 'Entry must export app or default DjongApp instance' });
        if (!json) console.log('  [FAIL] Entry must export app or default DjongApp instance');
      }
    } catch (err) {
      checks.push({ id: 'app-load', status: 'fail', message: err.message });
      if (!json) console.log(`  [FAIL] ${err.message}`);
    }
  } else {
    checks.push({ id: 'app-load', status: 'warn', message: `Entry file not found: ${target}` });
    if (!json) console.log(`  [WARN] Entry file not found: ${target}`);
  }
  if (json) {
    console.log(JSON.stringify({
      ok: checks.every((check) => check.status !== 'fail'),
      checks,
    }, null, 2));
  }
  process.exit(checks.every((check) => check.status !== 'fail') && major >= 22 ? 0 : 1);
} else if (cmd && cmd.startsWith('make:')) {
  const kind = cmd.slice('make:'.length);
  const rawName = args[1];
  // Restrict generator names to safe identifier/path characters (disallows spaces and '..' traversal)
  if (!rawName || !/^[a-zA-Z0-9_/-]+$/.test(rawName)) {
    console.error(`Usage: djong ${cmd} <name>`);
    process.exit(1);
  }

  // Writes a scaffolded file only if it does not already exist so user edits are never overwritten
  const writeGenerated = (dir, filename, content) => {
    const outDir = path.resolve(process.cwd(), dir);
    fs.mkdirSync(outDir, { recursive: true });
    const full = path.join(outDir, filename);
    if (fs.existsSync(full)) {
      console.error(`Already exists: ${full}`);
      process.exit(1);
    }
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content, 'utf8');
    console.log(`[DjongJS] Created ${path.relative(process.cwd(), full)}`);
  };

  if (kind === 'route') {
    writeGenerated(
      'routes',
      `${rawName}.js`,
      `import { s } from 'djongjs';\n\nconst inputSchema = s.object({ name: s.string().nonempty() });\n\nexport function GET(ctx) {\n  ctx.json({ route: '${rawName}', query: ctx.query });\n}\n\nexport function POST(ctx) {\n  const data = ctx.validate(inputSchema);\n  ctx.json({ created: data }, 201);\n}\n`
    );
  } else if (kind === 'middleware') {
    writeGenerated(
      'middlewares',
      `${rawName}.js`,
      `export function ${rawName.replace(/[^a-zA-Z0-9]/g, '_')}Middleware() {\n  return async (ctx, next) => {\n    // Before handler\n    await next();\n    // After handler\n  };\n}\n`
    );
  } else if (kind === 'plugin') {
    writeGenerated(
      'plugins',
      `${rawName}.js`,
      `import { definePlugin } from 'djongjs';\n\nexport const ${rawName.replace(/[^a-zA-Z0-9]/g, '_')}Plugin = definePlugin({\n  name: '${rawName}',\n  compatibility: '^0.3.0',\n  async setup(app, options = {}) {\n    app.get('/${rawName}/status', (ctx) => ctx.json({ plugin: '${rawName}', ok: true }));\n    return () => {\n      // Optional teardown cleanup\n    };\n  },\n});\n`
    );
  } else if (kind === 'test') {
    writeGenerated(
      'tests',
      `${rawName}.test.js`,
      `import { describe, it } from 'node:test';\nimport assert from 'node:assert/strict';\nimport { createApp, createTestClient } from 'djongjs';\n\ndescribe('${rawName}', () => {\n  it('works as expected', async () => {\n    const app = createApp();\n    app.get('/ping', (ctx) => ctx.json({ ok: true }));\n    const res = await createTestClient(app).get('/ping');\n    assert.equal(res.status, 200);\n  });\n});\n`
    );
  } else if (kind === 'model') {
    const cls = rawName.charAt(0).toUpperCase() + rawName.slice(1).replace(/[^a-zA-Z0-9]/g, '');
    const table = rawName.toLowerCase().replace(/[^a-z0-9_]/g, '_') + 's';
    writeGenerated(
      'models',
      `${cls}.js`,
      `import { s } from 'djongjs';\n\nexport const ${cls}Schema = s.object({\n  name: s.string().nonempty(),\n});\n\n/**\n * ${cls} model backed by DjongSQLite table().\n * Usage: const users = ${cls}Model(app.sql);\n */\nexport function ${cls}Model(sql) {\n  return sql.table('${table}', {\n    id: 'INTEGER PRIMARY KEY AUTOINCREMENT',\n    name: 'TEXT NOT NULL',\n    created_at: "TEXT DEFAULT CURRENT_TIMESTAMP",\n  });\n}\n`
    );
  } else if (kind === 'controller') {
    const cls = rawName.charAt(0).toUpperCase() + rawName.slice(1).replace(/[^a-zA-Z0-9]/g, '');
    writeGenerated(
      'controllers',
      `${cls}Controller.js`,
      `export const ${cls}Controller = {\n  index(ctx) {\n    ctx.json({ items: [] });\n  },\n  show(ctx) {\n    ctx.json({ id: ctx.params.id });\n  },\n  store(ctx) {\n    ctx.json({ created: ctx.body }, 201);\n  },\n  update(ctx) {\n    ctx.json({ id: ctx.params.id, updated: ctx.body });\n  },\n  destroy(ctx) {\n    ctx.json({ deleted: ctx.params.id });\n  },\n};\n\n/** Register REST routes: register${cls}Routes(app, '/${rawName.toLowerCase()}s') */\nexport function register${cls}Routes(app, base = '/${rawName.toLowerCase()}s') {\n  app.get(base, ${cls}Controller.index);\n  app.get(base + '/:id', ${cls}Controller.show);\n  app.post(base, ${cls}Controller.store);\n  app.put(base + '/:id', ${cls}Controller.update);\n  app.delete(base + '/:id', ${cls}Controller.destroy);\n}\n`
    );
  } else if (kind === 'view') {
    writeGenerated(
      'views',
      `${rawName}.js`,
      `import { html } from 'djongjs';\n\n/** XSS-safe server-rendered view. Usage: ctx.page({ title, body: ${rawName.replace(/[^a-zA-Z0-9]/g, '_')}View({ ... }) }) */\nexport function ${rawName.replace(/[^a-zA-Z0-9]/g, '_')}View({ title = '${rawName}', items = [] } = {}) {\n  return html\`\n    <main>\n      <h1>\${title}</h1>\n      <ul>\${items.map((i) => html\`<li>\${i}</li>\`)}</ul>\n    </main>\n  \`;\n}\n`
    );
  } else if (kind === 'module') {
    const cls = rawName.charAt(0).toUpperCase() + rawName.slice(1).replace(/[^a-zA-Z0-9]/g, '');
    const lower = rawName.toLowerCase().replace(/[^a-z0-9_]/g, '_');
    writeGenerated(
      `modules/${lower}`,
      'index.js',
      `import { s } from 'djongjs';\n\n/** Self-contained ${cls} module (model + controller + routes + RPC) as a plug/unplug plugin. */\nexport const ${cls}Module = {\n  name: '${lower}-module',\n  setup(app) {\n    const store = app.db.collection('${lower}s');\n\n    app.get('/${lower}s', (ctx) => ctx.json({ items: store.find() }));\n    app.get('/${lower}s/:id', (ctx) => {\n      const item = store.findOne({ id: ctx.params.id });\n      if (!item) return ctx.json({ ok: false, error: 'Not found' }, 404);\n      ctx.json(item);\n    });\n\n    app.action(\n      '${lower}.create',\n      s.object({ name: s.string().nonempty() }),\n      async (input) => store.insert(input)\n    );\n\n    return () => {};\n  },\n};\n\n// Usage: await app.plugin(${cls}Module);\n`
    );
  } else {
    console.error(`Unknown generator "${cmd}". Use make:route, make:model, make:controller, make:view, make:module, make:middleware, make:plugin, or make:test.`);
    process.exit(1);
  }
  process.exit(0);
} else {
  console.error(`Unknown command: ${cmd}`);
  printHelp();
  process.exit(1);
}
