// SecondWave entrypoint: wire the strategy in strategy.ts to the harness
// protocol shim vendored beside it. The grader runs `node main.ts`; batches
// arrive on stdin and order replies leave on stdout.

import { runBot } from './vendor/makefun-bot.ts';
import { onBatch } from './strategy.ts';

await runBot({ onBatch });
