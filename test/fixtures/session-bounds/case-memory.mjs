// The measure's case `memory` (test/bounds-measure.mjs): a job that keeps taking memory is stopped by the watch, and an honest
// job of the same session, its agent, and another project's session live on. Prints "bounded" last when all of it is so.
import { GROWER, HOLDS, MB, measured } from './case-processes.mjs';

await measured({ memory: 400 * MB }, GROWER, HOLDS(60));
