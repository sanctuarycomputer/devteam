// kit-1335's fixture probe: prints, one JSON event a line, what its mode file holds (params.mode). It is
// copied into a fixture repo, so it streams the file: the split tree rewrites readFileSync in test files
// to a helper imported from test/lib, which is not there.
import fs from 'node:fs';
fs.createReadStream(JSON.parse(process.env.DEVTEAM_PARAMS).mode).pipe(process.stdout);
