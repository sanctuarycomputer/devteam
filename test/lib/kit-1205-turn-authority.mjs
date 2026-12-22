import fs from 'node:fs';
import path from 'node:path';
import { testDir } from './kit.mjs';
import { cliRead } from './cli-source.mjs';

// The helpers test/turn-authority.test.mjs and its split files share, moved verbatim from test/turn-authority.test.mjs
// (kit-1205).

export const FAKE = JSON.parse(cliRead(fs.readFileSync, fs, path.join(testDir, 'fixtures', 'turn-authority', 'lines.json'), 'utf8'));
