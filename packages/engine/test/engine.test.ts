import { describe, expect, it } from "vitest";
import {
  COLS, DOWN, Game, KOI_START, LEFT, MAZES, NEST_CENTRE, RIGHT, ROWS, RecordedGame, TILE, UP,
  parseInputLog, positionOf, replay, type Dir,
} from "../src";

const open = (c: string | undefined) => c !== undefined && c !== "#" && c !== "-" && c !== "n";

/** A simple player: heads for the nearest food, keeping away from turtles. */
function autopilot(g: Game): Dir {
  const danger = g.turtles
    .filter((t) => !t.shelled && (t.state === "roam" || t.state === "leaving"))
    .map((t) => positionOf(t));
  let best: Dir = g.koi.dir;
  let bestCost = Infinity;
  for (const first of [UP, LEFT, DOWN, RIGHT] as Dir[]) {
    const seen = new Set([g.koi.y * COLS + g.koi.x]);
    let frontier = [{ x: g.koi.x, y: g.koi.y }];
    for (let depth = 1; depth < 60 && frontier.length; depth++) {
      const next: typeof frontier = [];
      for (const p of frontier) {
        for (const d of depth === 1 ? [first] : [0, 1, 2, 3]) {
          const x = (p.x + [0, -1, 0, 1][d]! + COLS) % COLS;
          const y = p.y + [-1, 0, 1, 0][d]!;
          const i = y * COLS + x;
          if (!open(g.maze[y]?.[x]) || seen.has(i)) continue;
          seen.add(i);
          if (danger.some((t) => Math.abs(t.x / TILE - x) + Math.abs(t.y / TILE - y) < 3.2 && depth < 6)) continue;
          if (g.food[i] && depth < bestCost) [best, bestCost] = [first, depth];
          next.push({ x, y });
        }
      }
      frontier = next;
    }
  }
  return best;
}

function play(seed: number, maxTicks = 200_000): RecordedGame {
  const g = new RecordedGame(seed);
  while (g.phase !== "over" && g.tick < maxTicks) {
    if (g.phase === "playing" && g.tick % 4 === 0) g.steer(autopilot(g));
    g.step();
  }
  return g;
}

describe.each(MAZES.map((m, i) => [i + 1, m] as const))("maze %i", (_, maze) => {
  it("has the right shape", () => {
    expect(maze).toHaveLength(ROWS);
    for (const row of maze) expect(row).toHaveLength(COLS);
    expect(maze.join("").match(/o/g)).toHaveLength(4);
  });

  it("has no dead ends, no wide pools, and every tile can be reached", () => {
    const at = (x: number, y: number) => maze[y]?.[(x + COLS) % COLS];
    let total = 0;
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        if (!open(at(x, y))) continue;
        total++;
        const exits = [at(x, y - 1), at(x - 1, y), at(x, y + 1), at(x + 1, y)].filter(open);
        expect(exits.length, `dead end at ${x},${y}`).toBeGreaterThan(1);
        const pool = [at(x + 1, y), at(x, y + 1), at(x + 1, y + 1)].every(open);
        expect(pool, `2x2 pool at ${x},${y}`).toBe(false);
      }
    }
    const seen = new Set<string>();
    const queue = [[KOI_START.x, KOI_START.y]];
    for (const [x, y] of queue as [number, number][]) {
      const key = `${x},${y}`;
      if (seen.has(key) || !open(at(x, y))) continue;
      seen.add(key);
      queue.push([x, y - 1], [x, y + 1], [(x + 1) % COLS, y], [(x + COLS - 1) % COLS, y]);
    }
    expect(seen.size).toBe(total);
  });
});

describe("game", () => {
  const started = (seed = 1) => {
    const g = new Game(seed);
    while (g.phase === "ready") g.step();
    return g;
  };

  it("eats grains as the koi swims", () => {
    const g = started();
    for (let i = 0; i < 40; i++) g.step();
    expect(g.score).toBeGreaterThanOrEqual(40);
    expect(g.koi.x).toBeLessThan(KOI_START.x);
  });

  it("reverses at once and stops at a bank", () => {
    const g = started();
    for (let i = 0; i < 12; i++) g.step();
    const before = positionOf(g.koi).x;
    g.steer(RIGHT);
    g.step();
    expect(positionOf(g.koi).x).toBeGreaterThan(before);
    g.steer(LEFT);
    for (let i = 0; i < 90; i++) g.step();
    expect(g.koi.moving).toBe(false);
    expect(g.koi.progress).toBe(0);
  });

  it("sends turtles into their shells, pays more for each bump, and sends them home", () => {
    const g = started();
    g.food[g.koi.y * COLS + g.koi.x] = 2;
    g.step();
    expect(g.turtles.every((t) => t.shelled)).toBe(true);
    const points: number[] = [];
    for (const t of g.turtles.slice(0, 2)) {
      Object.assign(t, { x: g.koi.x, y: g.koi.y, progress: g.koi.progress, dir: g.koi.dir, state: "roam", turnAround: false });
      while (g.pauseTicks > 0) g.step();
      g.step();
      points.push(...g.events.flatMap((e) => (e.type === "bump" ? [e.points] : [])));
    }
    expect(points).toEqual([200, 400]);
    let home = false;
    for (let i = 0; i < 400 && !home; i++) {
      g.step();
      const t = g.turtles[1]!;
      home = t.state !== "sunk" && Math.abs(t.y - NEST_CENTRE.y) <= 1;
    }
    expect(home).toBe(true);
  });

  it("ends after three catches if nobody steers", () => {
    const g = new Game(7);
    let catches = 0;
    while (g.phase !== "over" && g.tick < 100_000) {
      g.step();
      catches += g.events.filter((e) => e.type === "caught").length;
    }
    expect(g.phase).toBe("over");
    expect(catches).toBe(3);
  });

  it("keeps every swimmer in the water while all three mazes are cleared", () => {
    for (let seed = 1; seed <= 4; seed++) {
      const g = new Game(seed);
      let strayed = 0;
      while (g.level <= 4 && g.tick < 200_000) {
        g.lives = 3; // The autopilot is no champion, so it never runs out.
        if (g.phase === "playing" && g.tick % 4 === 0) g.steer(autopilot(g));
        g.step();
        if (!open(g.maze[g.koi.y]?.[g.koi.x])) strayed++;
        for (const t of g.turtles) {
          if ((g.maze[t.y]?.[t.x] ?? "#") === "#" || t.progress >= TILE) strayed++;
        }
      }
      expect(strayed).toBe(0);
      expect(g.level, `seed ${seed}`).toBe(5);
    }
  });
});

describe("replay", () => {
  it("gives the same result from the seed and inputs alone", () => {
    const g = play(42);
    expect(g.phase).toBe("over");
    const sent = parseInputLog(JSON.parse(JSON.stringify(g.inputs)))!;
    expect(replay(42, sent)).toEqual({ score: g.score, level: g.level, ticks: g.tick });
    expect(replay(42, sent, 500)).toBeNull();
  });

  it("rejects malformed logs", () => {
    for (const bad of [null, {}, [[1]], [[5, 0], [4, 0]], [[1, 4]], [[1.5, 0]], [[-1, 0]], [["1", 0]]]) {
      expect(parseInputLog(bad)).toBeNull();
    }
  });
});
