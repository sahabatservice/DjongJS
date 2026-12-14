const vscode = require('vscode');
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');

function getEntryFile() {
  return vscode.workspace.getConfiguration('djongjs').get('entryFile', 'app.js');
}

function getWorkspaceFolder() {
  return vscode.workspace.workspaceFolders?.[0];
}

function resolveDjongCli(workspaceFolder) {
  if (!workspaceFolder) return null;
  const candidates = [
    path.join(workspaceFolder.uri.fsPath, 'node_modules', 'djongjs', 'bin', 'djong.js'),
    path.join(workspaceFolder.uri.fsPath, 'bin', 'djong.js'),
  ];
  return candidates.find((candidate) => fs.existsSync(candidate)) || null;
}

function runDjong(context, args) {
  const folder = getWorkspaceFolder();
  if (!folder) {
    vscode.window.showErrorMessage('Open a workspace folder to run DjongJS.');
    return;
  }
  const cli = resolveDjongCli(folder);
  if (!cli) {
    vscode.window.showErrorMessage('DjongJS CLI was not found in the workspace.');
    return;
  }
  const terminal = vscode.window.createTerminal({
    name: context,
    cwd: folder.uri.fsPath,
  });
  terminal.sendText(`${JSON.stringify(process.execPath)} ${JSON.stringify(cli)} ${args.join(' ')}`);
  terminal.show();
}

function runDoctor(diagnostics, collection, documentUri) {
  const folder = getWorkspaceFolder();
  if (!folder) return;
  const cli = resolveDjongCli(folder);
  if (!cli) return;

  const entryFile = getEntryFile();
  const child = spawn(process.execPath, [cli, 'doctor', entryFile, '--json'], {
    cwd: folder.uri.fsPath,
  });
  let stdout = '';
  child.stdout.on('data', (chunk) => { stdout += chunk; });
  child.stderr.on('data', (chunk) => {
    if (chunk.toString().trim()) {
      diagnostics.push(new vscode.Diagnostic(
        new vscode.Range(0, 0, 0, 1),
        `DjongJS Doctor: ${chunk.toString().trim()}`,
        vscode.DiagnosticSeverity.Error
      ));
      collection.set(documentUri, diagnostics);
    }
  });
  child.on('close', () => {
    try {
      const result = JSON.parse(stdout);
      for (const check of result.checks || []) {
        if (check.status === 'fail') {
          diagnostics.push(new vscode.Diagnostic(
            new vscode.Range(0, 0, 0, 1),
            `DjongJS: ${check.message}`,
            vscode.DiagnosticSeverity.Error
          ));
        } else if (check.status === 'warn') {
          diagnostics.push(new vscode.Diagnostic(
            new vscode.Range(0, 0, 0, 1),
            `DjongJS: ${check.message}`,
            vscode.DiagnosticSeverity.Warning
          ));
        }
      }
      collection.set(documentUri, diagnostics);
    } catch {
      // The CLI is the source of truth; malformed output is intentionally ignored.
    }
  });
}

function addSourceDiagnostics(document, collection) {
  if (!vscode.workspace.getConfiguration('djongjs').get('diagnostics.enabled', true)) {
    collection.delete(document.uri);
    return;
  }
  if (document.languageId !== 'javascript') {
    collection.delete(document.uri);
    return;
  }

  const diagnostics = [];
  const text = document.getText();
  const lines = text.split(/\r?\n/);

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const insecureMcp = /enableMcp\s*\(\s*\)/.test(line);
    if (insecureMcp) {
      diagnostics.push(new vscode.Diagnostic(
        new vscode.Range(index, line.indexOf('enableMcp'), index, line.length),
        'DjongJS MCP requires authToken or an explicit allowPublic: true.',
        vscode.DiagnosticSeverity.Error
      ));
    }

    const httpSql = /http\+sql:\/\//.test(line);
    if (httpSql) {
      diagnostics.push(new vscode.Diagnostic(
        new vscode.Range(index, line.indexOf('http+sql'), index, line.length),
        'Use https+sql:// unless plaintext HTTP SQL is explicitly required.',
        vscode.DiagnosticSeverity.Warning
      ));
    }
  }

  const folder = getWorkspaceFolder();
  if (folder && path.basename(document.uri.fsPath) === getEntryFile()) {
    runDoctor(diagnostics, collection, document.uri);
  }
  collection.set(document.uri, diagnostics);
}

function activate(context) {
  const collection = vscode.languages.createDiagnosticCollection('djongjs');
  context.subscriptions.push(collection);

  context.subscriptions.push(
    vscode.commands.registerCommand('djongjs.doctor', () => runDjong('DjongJS Doctor', ['doctor', getEntryFile()])),
    vscode.commands.registerCommand('djongjs.routes', () => runDjong('DjongJS Routes', ['routes', getEntryFile()])),
    vscode.commands.registerCommand('djongjs.test', () => runDjong('DjongJS Tests', ['test'])),
    vscode.commands.registerCommand('djongjs.codegen', () => runDjong('DjongJS Codegen', ['codegen', getEntryFile()])),
  );

  for (const document of vscode.workspace.textDocuments) {
    addSourceDiagnostics(document, collection);
  }
  context.subscriptions.push(
    vscode.workspace.onDidOpenTextDocument((document) => addSourceDiagnostics(document, collection)),
    vscode.workspace.onDidSaveTextDocument((document) => addSourceDiagnostics(document, collection)),
    vscode.workspace.onDidCloseTextDocument((document) => collection.delete(document.uri)),
  );
}

function deactivate() {}

module.exports = { activate, deactivate };
