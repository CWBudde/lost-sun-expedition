// Scripted runs of the native build without a window: `threert-render live`, driven over stdin.
//
//   bun native/drive.ts roll    drop a ball and snapshot it rolling
//   bun native/drive.ts game    start a game, plunge, flip, snapshot
//
// Waits for the runtime to be up before it sends anything, so a slow setup does not eat the input. Snapshots land in
// native/out/, the per-frame timings in native/out/frames.jsonl.
import { spawn } from 'node:child_process';
import { join } from 'node:path';

const here = import.meta.dir;
const bin = process.env.THREERT_RENDER ?? join(here, '../../ThreeRT/renderer/target/release/threert-render');
const scale = process.env.SCALE ?? '0.5';
const which = process.argv[2] ?? 'game';

const child = spawn(
  bin,
  [
    'live',
    join(here, 'out/pinball.js'),
    '--assets',
    join(here, 'assets'),
    '--scale',
    scale,
    '--frame-log',
    join(here, 'out/frames.jsonl'),
  ],
  { stdio: ['pipe', 'ignore', 'pipe'] },
);
const send = (cmd: object): void => void child.stdin.write(`${JSON.stringify(cmd)}\n`);
const keys = (k: string[]): void => send({ cmd: 'host', messages: [{ t: 'input', keys: k }] });
const snap = (name: string): void => send({ cmd: 'snapshot', path: join(here, `out/${name}.png`) });
const wait = (s: number): Promise<void> => new Promise((r) => setTimeout(r, s * 1000));

let up: () => void;
const ready = new Promise<void>((r) => {
  up = r;
});
let interrupted = 0;
child.stderr.setEncoding('utf8');
child.stderr.on('data', (chunk: string) => {
  for (const line of chunk.split('\n')) {
    if (line.startsWith('live: ') && line.includes(' fps on ')) up();
    if (line.includes('interrupted')) interrupted++;
    if (line.startsWith('[game]') || line.includes('snapshot') || line.includes('rror')) console.log(line);
  }
});

await ready;
// The first frames build the view's history.
await wait(2);
if (which === 'roll') {
  send({ cmd: 'event', type: 'drop', payload: { balls: [[200, 700]] } });
  for (let i = 1; i <= 6; i++) {
    await wait(0.25);
    snap(`roll-${i}`);
  }
} else {
  keys(['S']);
  await wait(0.3);
  keys([]);
  await wait(1.5);
  keys(['Space']);
  await wait(1.2);
  keys([]);
  for (let i = 1; i <= 6; i++) {
    await wait(0.6);
    snap(`game-${i}`);
  }
  for (let i = 0; i < 8; i++) {
    keys(['Left', 'Right']);
    await wait(0.25);
    keys([]);
    await wait(0.6);
  }
  snap('game-9');
}
await wait(1.5);
send({ cmd: 'quit' });
await new Promise((r) => child.on('exit', r));
console.log(`frame scripts interrupted: ${interrupted}`);
