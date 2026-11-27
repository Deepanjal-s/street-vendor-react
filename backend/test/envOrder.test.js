import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

// ES modules run all imports before the importing file's own code, so `dotenv.config()` in server.js used to run
// after app.js and the route modules had read TRUST_PROXY and AUTH_RATE_LIMIT. .env must load in the first import.
describe('environment loading', () => {
  it('loads .env before any module that reads it', () => {
    const src = fs.readFileSync(path.join(import.meta.dirname, '..', 'server.js'), 'utf8');
    const firstImport = src.split(/\r?\n/).find((line) => line.startsWith('import '));
    expect(firstImport?.startsWith("import 'dotenv/config';")).toBe(true);
  });
});
