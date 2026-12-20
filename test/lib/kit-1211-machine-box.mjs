// machine.box's helpers shared by test/machine.box*.test.mjs.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { baseEnv, home, kitAt, tmuxSh } from './machine-fixture.mjs';
import { cliRead } from './cli-source.mjs';

export const lines = (r) => Object.fromEntries(r.stdout.trim().split('\n').filter(Boolean).map((l) => { const i = l.indexOf(': '); return [l.slice(0, i), l.slice(i + 2)]; }));

export const OLD = ['v0.25.0', 'v0.28.0', 'v0.30.0'];

export const tagsMissing = () => [...OLD, 'v0.32.0'].filter((t) => !kitAt(t));

export const skipOld = () => { const m = tagsMissing(); if (m.length && process.env.CI) throw new Error(`no ${m.join(', ')} in this checkout`); return m.length ? `no ${m.join(', ')} in this checkout` : false; };

export const claudeCalls = (r) => (fs.existsSync(path.join(r, '.claude-calls')) ? cliRead(fs.readFileSync, fs, path.join(r, '.claude-calls'), 'utf8').trim().split('\n').filter(Boolean) : []);

export const upList = path.join(home, '.devteam-supervisors.boot');

export const listLine = (r, ago = 60) => `${Math.floor(Date.now() / 1000) - ago} ${r}\n`;

export const homeSession = () => { tmuxSh(['kill-session', '-t', '=home']); execFileSync('tmux', ['new-session', '-d', '-s', 'home', '-n', 'operator', '-x', '200', '-y', '50', 'sleep 86400'], { env: baseEnv }); };

export const windowsIn = (s) => (tmuxSh(['list-windows', '-t', `=${s}`, '-F', '#W']).stdout ?? '').split('\n').filter(Boolean);
