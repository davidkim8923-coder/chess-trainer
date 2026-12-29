// Plays adjacent strength levels against each other with the real engine in Node, to check that
// a higher level really beats a lower one. Usage: npx tsx scripts/calibrate.ts [games=20] [pairs=1-2,2-3,...]
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { GameSession } from '../src/core/game';
import { UciEngine, type UciPort } from '../src/engine/uci-engine';
import { computerAnalyzeOptions, pickComputerMove, strengthFor } from '../src/strength/levels';

const ENGINE = fileURLToPath(new URL('../node_modules/stockfish/bin/stockfish-19-lite-single.js', import.meta.url));
const MAX_PLIES = 400;

function nodeEngine(): { engine: UciEngine; quit(): void } {
  const child = spawn(process.execPath, [ENGINE], { stdio: ['pipe', 'pipe', 'inherit'] });
  const listeners: ((e: { data: unknown }) => void)[] = [];
  createInterface({ input: child.stdout }).on('line', (line) => listeners.forEach((l) => l({ data: line })));
  const port: UciPort = { postMessage: (c) => child.stdin.write(c + '\n'), addEventListener: (_t, l) => listeners.push(l) };
  return { engine: new UciEngine(port), quit: () => child.kill() };
}

async function playGame(engine: UciEngine, white: number, black: number): Promise<'w' | 'b' | null> {
  const g = new GameSession('w');
  await engine.newGame();
  for (let ply = 0; ply < MAX_PLIES; ply++) {
    const st = g.status();
    if (st.over) return st.winner;
    const level = g.turn() === 'w' ? white : black;
    const opts = computerAnalyzeOptions(level);
    const lines = await engine.analyze(g.position(), opts, strengthFor(level));
    const legal = g.legalMoves().map((m) => m.from + m.to + (m.promotion ?? ''));
    g.play(pickComputerMove(lines, legal, level, Math.random)) ?? g.play(legal[0]);
  }
  return null;
}

async function runPair(lo: number, hi: number, games: number): Promise<string> {
  const { engine, quit } = nodeEngine();
  await engine.init();
  let score = 0, w = 0, d = 0, l = 0;
  for (let i = 0; i < games; i++) {
    const hiWhite = i % 2 === 0;
    const winner = await playGame(engine, hiWhite ? hi : lo, hiWhite ? lo : hi);
    if (winner === null) { score += 0.5; d++; } else if ((winner === 'w') === hiWhite) { score += 1; w++; } else l++;
  }
  quit();
  const pass = score >= games * 0.6;
  return `${lo} vs ${hi}: 높은 레벨 ${score}/${games} (승 ${w} 무 ${d} 패 ${l}) ${pass ? 'OK' : 'FAIL'}`;
}

const games = Number(process.argv[2] ?? 20);
const pairs = (process.argv[3] ?? '1-2,2-3,3-4,4-5,5-6').split(',').map((p) => p.split('-').map(Number) as [number, number]);
const started = Date.now();
const results = await Promise.all(pairs.map(([a, b]) => runPair(a, b, games)));
console.log(results.join('\n'));
console.log(`(${Math.round((Date.now() - started) / 1000)}초)`);
