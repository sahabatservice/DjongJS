import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

describe('DjongJS governance and roadmap', () => {
  it('provides governance, roadmap, and an RFC template', () => {
    const root = process.cwd();
    const requiredFiles = [
      'GOVERNANCE.md',
      'ROADMAP.md',
      'rfcs/README.md',
      'rfcs/0000-template.md',
      '.github/ISSUE_TEMPLATE/rfc.yml',
    ];

    for (const file of requiredFiles) {
      assert.equal(
        fs.existsSync(path.join(root, file)),
        true,
        `Missing governance file: ${file}`
      );
    }

    const governance = fs.readFileSync(path.join(root, 'GOVERNANCE.md'), 'utf8');
    assert.match(governance, /RFC lifecycle/);
    assert.match(governance, /Breaking public API changes/);
    assert.match(governance, /Release authority/);

    const template = fs.readFileSync(path.join(root, 'rfcs/0000-template.md'), 'utf8');
    assert.match(template, /## Compatibility/);
    assert.match(template, /## Testing and observability/);
  });

  it('README links governance and roadmap', () => {
    const readme = fs.readFileSync(path.join(process.cwd(), 'README.md'), 'utf8');
    assert.match(readme, /\[Governance\]\(\.\/GOVERNANCE\.md\)/);
    assert.match(readme, /\[Roadmap\]\(\.\/ROADMAP\.md\)/);
  });
});
