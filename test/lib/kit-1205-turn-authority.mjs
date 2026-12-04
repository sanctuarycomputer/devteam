import fs from 'node:fs';
import path from 'node:path';
import { testDir } from './kit.mjs';

// The helpers test/turn-authority.test.mjs and its split files share, moved verbatim from test/turn-authority.test.mjs
// (kit-1205).

export const FAKE = JSON.parse(fs.readFileSync(path.join(testDir, 'fixtures', 'turn-authority', 'lines.json'), 'utf8'));
