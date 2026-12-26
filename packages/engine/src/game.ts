import {
  COLS,
  KOI_START,
  MAZES,
  NEST_CENTRE,
  NEST_EXIT,
  ROWS,
  TREAT_SPOT,
  TUNNEL_ROW,
  mazeIndexForLevel,
} from "./mazes";

/*
 * The whole game, with no reference to a browser, a clock or Math.random.
 * One step() is 1/60 s. All state is integers, so the same seed and the same
 * inputs give the same game on every device. The server relies on that to
 * check scores (see replay.ts), so any change to the rules here must bump
 * RULES_VERSION.
 */
export const RULES_VERSION = 1;
export const TICKS_PER_SECOND = 60;
/** Distance units in one tile. */
export const TILE = 1000;

export type Dir = 0 | 1 | 2 | 3;
export const UP: Dir = 0;
export const LEFT: Dir = 1;
export const DOWN: Dir = 2;
export const RIGHT: Dir = 3;
const DX = [0, -1, 0, 1] as const;
const DY = [-1, 0, 1, 0] as const;
const DIRS: readonly Dir[] = [UP, LEFT, DOWN, RIGHT];
const opposite = (d: Dir): Dir => ((d + 2) % 4) as Dir;

export type Phase = "ready" | "playing" | "caught" | "cleared" | "over";
export type TurtleName = "dash" | "lurk" | "drift" | "mope";
/** nest: waiting. leaving: on the way out. roam: in the canals. sunk: going home after a bump. */
export type TurtleState = "nest" | "leaving" | "roam" | "sunk";

/** Something that swims from tile (x, y) towards its neighbour in `dir`. */
export interface Swimmer {
  x: number;
  y: number;
  dir: Dir;
  /** 0..TILE-1, how far it is towards the next tile. */
  progress: number;
}

export interface Koi extends Swimmer {
  wanted: Dir;
  moving: boolean;
}

export interface Turtle extends Swimmer {
  name: TurtleName;
  state: TurtleState;
  /** Hiding in its shell because the koi ate a lotus. */
  shelled: boolean;
  turnAround: boolean;
}

export type GameEvent =
  | { type: "grain" }
  | { type: "lotus" }
  | { type: "bump"; points: number; x: number; y: number }
  | { type: "treat"; points: number; x: number; y: number }
  | { type: "caught" }
  | { type: "extraLife" }
  | { type: "cleared" }
  | { type: "start" }
  | { type: "over" };

const READY_TICKS = 120;
const CAUGHT_TICKS = 100;
const CLEARED_TICKS = 130;
const BUMP_PAUSE_TICKS = 30;
const TREAT_TICKS = 570;
const EXTRA_LIFE_AT = 10_000;
const CONTACT = 620;
/** Turning this soon after passing a junction still counts. */
const LATE_TURN = 280;
const NEST_WAIT = [0, 120, 420, 780] as const;
/** Alternating spells of wandering to corners and chasing, in ticks. The last chase never ends. */
const SPELLS = [420, 1200, 420, 1200, 300, 1200, 300] as const;
const TREAT_POINTS = [100, 300, 500, 700, 1000, 2000, 3000, 5000] as const;
const CORNERS: Record<TurtleName, { x: number; y: number }> = {
  dash: { x: COLS - 2, y: 0 },
  lurk: { x: 1, y: 0 },
  drift: { x: COLS - 2, y: ROWS - 1 },
  mope: { x: 1, y: ROWS - 1 },
};

interface Pace {
  koi: number;
  turtle: number;
  shelled: number;
  tunnel: number;
  shellTicks: number;
}

export function paceForLevel(level: number): Pace {
  const n = Math.min(level - 1, 12);
  return {
    koi: 126 + Math.min(n, 5) * 3,
    turtle: 112 + n * 3,
    shelled: 66 + n * 2,
    tunnel: 66 + n * 2,
    shellTicks: Math.max(120, 420 - n * 30),
  };
}

const wrapX = (x: number) => (x + COLS) % COLS;

export class Game {
  readonly seed: number;
  tick = 0;
  level = 1;
  score = 0;
  lives = 3;
  phase: Phase = "ready";
  phaseTicks = READY_TICKS;
  maze: readonly string[] = MAZES[0]!;
  /** What is left in each tile: 0 nothing, 1 grain, 2 lotus. */
  food: Uint8Array = new Uint8Array(COLS * ROWS);
  foodLeft = 0;
  koi!: Koi;
  turtles: Turtle[] = [];
  /** Ticks until the turtles come out of their shells. */
  shellTicks = 0;
  /** Ticks left for the bonus treat, 0 when there is none. */
  treatTicks = 0;
  /** Short freeze after a bump. */
  pauseTicks = 0;
  /** What happened during the last step(), for sound and effects. */
  events: GameEvent[] = [];

  private random: number;
  private foodEaten = 0;
  private bumpChain = 0;
  private gotExtraLife = false;
  private lifeTicks = 0;
  private spell = 0;
  private spellTicks = 0;
  private pace: Pace = paceForLevel(1);
  private homeward: Int16Array = new Int16Array(0);

  constructor(seed: number) {
    this.seed = seed >>> 0;
    this.random = this.seed;
    this.loadLevel();
  }

  get treatPoints(): number {
    return TREAT_POINTS[Math.min(this.level - 1, TREAT_POINTS.length - 1)]!;
  }

  steer(dir: Dir): void {
    this.koi.wanted = dir;
  }

  step(): void {
    this.events = [];
    if (this.phase === "over") return;
    this.tick++;

    if (this.phase !== "playing") {
      if (--this.phaseTicks <= 0) this.endPhase();
      return;
    }
    if (this.pauseTicks > 0) {
      this.pauseTicks--;
      return;
    }

    this.lifeTicks++;
    this.tickTimers();
    this.moveKoi();
    this.eat();
    if (this.foodLeft === 0) {
      this.setPhase("cleared", CLEARED_TICKS);
      this.events.push({ type: "cleared" });
      return;
    }
    // Checking before and after the turtles move stops the two passing through each other.
    if (this.meetTurtles()) return;
    for (const t of this.turtles) this.moveTurtle(t);
    this.meetTurtles();
  }

  // --- set-up -------------------------------------------------------------

  private loadLevel(): void {
    this.maze = MAZES[mazeIndexForLevel(this.level)]!;
    this.pace = paceForLevel(this.level);
    this.food = new Uint8Array(COLS * ROWS);
    this.foodLeft = 0;
    this.foodEaten = 0;
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        const c = this.maze[y]![x];
        const f = c === "." ? 1 : c === "o" ? 2 : 0;
        this.food[y * COLS + x] = f;
        if (f) this.foodLeft++;
      }
    }
    this.homeward = this.distancesTo(NEST_CENTRE.x, NEST_CENTRE.y);
    this.placeSwimmers();
  }

  private placeSwimmers(): void {
    this.koi = { ...KOI_START, dir: LEFT, wanted: LEFT, progress: 0, moving: false };
    const nested = (name: TurtleName, x: number): Turtle => ({
      name, x, y: NEST_CENTRE.y, dir: UP, progress: 0,
      state: "nest", shelled: false, turnAround: false,
    });
    this.turtles = [
      { ...nested("dash", NEST_EXIT.x), y: NEST_EXIT.y, dir: LEFT, state: "roam" },
      nested("lurk", 10),
      nested("drift", 9),
      nested("mope", 11),
    ];
    this.shellTicks = 0;
    this.treatTicks = 0;
    this.pauseTicks = 0;
    this.bumpChain = 0;
    this.lifeTicks = 0;
    this.spell = 0;
    this.spellTicks = SPELLS[0];
    this.setPhase("ready", READY_TICKS);
  }

  private setPhase(phase: Phase, ticks: number): void {
    this.phase = phase;
    this.phaseTicks = ticks;
  }

  private endPhase(): void {
    if (this.phase === "ready") {
      this.setPhase("playing", 0);
      this.events.push({ type: "start" });
    } else if (this.phase === "cleared") {
      this.level++;
      this.loadLevel();
    } else if (this.phase === "caught") {
      if (this.lives === 0) {
        this.setPhase("over", 0);
        this.events.push({ type: "over" });
      } else {
        this.placeSwimmers();
      }
    }
  }

  // --- rules --------------------------------------------------------------

  private tickTimers(): void {
    if (this.treatTicks > 0) this.treatTicks--;
    if (this.shellTicks > 0) {
      if (--this.shellTicks === 0) {
        for (const t of this.turtles) t.shelled = false;
      }
      return; // Wander and chase spells wait while the lotus lasts.
    }
    if (this.spell < SPELLS.length && --this.spellTicks <= 0) {
      this.spell++;
      this.spellTicks = SPELLS[this.spell] ?? 0;
      for (const t of this.turtles) if (t.state === "roam") t.turnAround = true;
    }
  }

  private addScore(points: number): void {
    this.score += points;
    if (!this.gotExtraLife && this.score >= EXTRA_LIFE_AT) {
      this.gotExtraLife = true;
      this.lives++;
      this.events.push({ type: "extraLife" });
    }
  }

  private eat(): void {
    const { x, y } = nearestTile(this.koi);
    const i = y * COLS + x;
    const f = this.food[i];
    if (f) {
      this.food[i] = 0;
      this.foodLeft--;
      this.foodEaten++;
      this.addScore(f === 2 ? 50 : 10);
      this.events.push({ type: f === 2 ? "lotus" : "grain" });
      if (f === 2) this.scareTurtles();
      if (this.foodEaten === 60 || this.foodEaten === 130) this.treatTicks = TREAT_TICKS;
    }
    if (this.treatTicks > 0 && x === TREAT_SPOT.x && y === TREAT_SPOT.y) {
      this.treatTicks = 0;
      const points = this.treatPoints;
      this.addScore(points);
      this.events.push({ type: "treat", points, x: x * TILE, y: y * TILE });
    }
  }

  private scareTurtles(): void {
    this.shellTicks = this.pace.shellTicks;
    this.bumpChain = 0;
    for (const t of this.turtles) {
      if (t.state === "sunk") continue;
      t.shelled = true;
      if (t.state === "roam") t.turnAround = true;
    }
  }

  /** Returns true when play has to stop for this tick. */
  private meetTurtles(): boolean {
    const k = positionOf(this.koi);
    for (const t of this.turtles) {
      if (t.state !== "roam" && t.state !== "leaving") continue;
      const p = positionOf(t);
      if (Math.abs(p.x - k.x) + Math.abs(p.y - k.y) >= CONTACT) continue;
      if (t.shelled) {
        const points = 200 << this.bumpChain;
        this.bumpChain++;
        t.shelled = false;
        t.state = "sunk";
        this.pauseTicks = BUMP_PAUSE_TICKS;
        this.addScore(points);
        this.events.push({ type: "bump", points, x: p.x, y: p.y });
      } else {
        this.lives--;
        this.setPhase("caught", CAUGHT_TICKS);
        this.events.push({ type: "caught" });
      }
      return true;
    }
    return false;
  }

  // --- movement -----------------------------------------------------------

  private isOpen(x: number, y: number, dir: Dir, throughGate = false): boolean {
    const c = this.maze[y + DY[dir]]?.[wrapX(x + DX[dir])];
    if (c === undefined || c === "#") return false;
    return throughGate || (c !== "-" && c !== "n");
  }

  private moveKoi(): void {
    const k = this.koi;
    if (k.wanted !== k.dir) {
      if (k.progress === 0 || k.progress <= LATE_TURN) {
        if (this.isOpen(k.x, k.y, k.wanted)) k.dir = k.wanted;
      } else if (k.wanted === opposite(k.dir)) {
        reverse(k);
      }
    }
    if (k.progress === 0 && !this.isOpen(k.x, k.y, k.dir)) {
      k.moving = false;
      return;
    }
    k.moving = true;
    k.progress += this.pace.koi;
    if (k.progress < TILE) return;
    advance(k);
    if (k.wanted !== k.dir && this.isOpen(k.x, k.y, k.wanted)) k.dir = k.wanted;
    if (!this.isOpen(k.x, k.y, k.dir)) k.progress = 0;
  }

  private moveTurtle(t: Turtle): void {
    if (t.state === "nest") {
      if (this.lifeTicks < NEST_WAIT[this.turtles.indexOf(t)]!) return;
      t.state = "leaving";
      t.dir = this.chooseDir(t);
    }
    if (t.turnAround) {
      t.turnAround = false;
      if (t.progress > 0) reverse(t);
      else if (this.isOpen(t.x, t.y, opposite(t.dir))) t.dir = opposite(t.dir);
    }
    t.progress += this.turtleSpeed(t);
    if (t.progress < TILE) return;
    advance(t);
    if (t.state === "leaving" && t.x === NEST_EXIT.x && t.y === NEST_EXIT.y) {
      t.state = "roam";
    } else if (t.state === "sunk" && t.x === NEST_CENTRE.x && t.y === NEST_CENTRE.y) {
      t.state = "leaving";
    }
    t.dir = this.chooseDir(t);
  }

  private turtleSpeed(t: Turtle): number {
    if (t.state === "sunk") return 260;
    if (t.state === "leaving") return 66;
    if (t.y === TUNNEL_ROW && (t.x < 4 || t.x >= COLS - 4)) return this.pace.tunnel;
    if (t.shelled) return this.pace.shelled;
    // Dash gets quicker as the canals empty.
    if (t.name === "dash" && this.foodLeft <= 30) return this.pace.turtle + 7;
    return this.pace.turtle;
  }

  private chooseDir(t: Turtle): Dir {
    if (t.state === "leaving") {
      if (t.x !== NEST_EXIT.x) return t.x < NEST_EXIT.x ? RIGHT : LEFT;
      return UP;
    }
    if (t.state === "sunk") {
      let best = t.dir;
      let bestDistance = Infinity;
      for (const d of DIRS) {
        if (!this.isOpen(t.x, t.y, d, true)) continue;
        const distance = this.homeward[(t.y + DY[d]) * COLS + wrapX(t.x + DX[d])]!;
        if (distance < bestDistance) [best, bestDistance] = [d, distance];
      }
      return best;
    }

    const options = DIRS.filter((d) => d !== opposite(t.dir) && this.isOpen(t.x, t.y, d));
    if (options.length === 0) return opposite(t.dir);
    if (options.length === 1) return options[0]!;
    if (t.shelled) return options[this.nextRandom() % options.length]!;

    const goal = this.goalFor(t);
    let best = options[0]!;
    let bestDistance = Infinity;
    for (const d of options) {
      const dx = t.x + DX[d] - goal.x;
      const dy = t.y + DY[d] - goal.y;
      const distance = dx * dx + dy * dy;
      if (distance < bestDistance) [best, bestDistance] = [d, distance];
    }
    return best;
  }

  private goalFor(t: Turtle): { x: number; y: number } {
    const wandering = this.spell % 2 === 0 && this.spell < SPELLS.length;
    if (wandering) return CORNERS[t.name];
    const k = this.koi;
    const ahead = (n: number) => ({ x: k.x + DX[k.dir] * n, y: k.y + DY[k.dir] * n });
    switch (t.name) {
      case "dash":
        return k;
      case "lurk":
        return ahead(4);
      case "drift": {
        // Comes at the koi from the side opposite Dash.
        const dash = this.turtles[0]!;
        const p = ahead(2);
        return { x: 2 * p.x - dash.x, y: 2 * p.y - dash.y };
      }
      case "mope": {
        const dx = t.x - k.x;
        const dy = t.y - k.y;
        return dx * dx + dy * dy > 49 ? k : CORNERS.mope;
      }
    }
  }

  /** Steps from every tile to (x, y), through the nest gate if needed. */
  private distancesTo(x: number, y: number): Int16Array {
    const distance = new Int16Array(COLS * ROWS).fill(32767);
    distance[y * COLS + x] = 0;
    const queue = [[x, y] as const];
    for (const [cx, cy] of queue) {
      for (const d of DIRS) {
        if (!this.isOpen(cx, cy, d, true)) continue;
        const nx = wrapX(cx + DX[d]);
        const ny = cy + DY[d];
        if (distance[ny * COLS + nx]! !== 32767) continue;
        distance[ny * COLS + nx] = distance[cy * COLS + cx]! + 1;
        queue.push([nx, ny]);
      }
    }
    return distance;
  }

  /** mulberry32 */
  private nextRandom(): number {
    this.random = (this.random + 0x6d2b79f5) | 0;
    let r = this.random;
    r = Math.imul(r ^ (r >>> 15), r | 1);
    r ^= r + Math.imul(r ^ (r >>> 7), r | 61);
    return (r ^ (r >>> 14)) >>> 0;
  }
}

function advance(s: Swimmer): void {
  s.x = wrapX(s.x + DX[s.dir]);
  s.y += DY[s.dir];
  s.progress -= TILE;
}

function reverse(s: Swimmer): void {
  s.x = wrapX(s.x + DX[s.dir]);
  s.y += DY[s.dir];
  s.progress = TILE - s.progress;
  s.dir = opposite(s.dir);
}

function nearestTile(s: Swimmer): { x: number; y: number } {
  if (s.progress < TILE / 2) return { x: s.x, y: s.y };
  return { x: wrapX(s.x + DX[s.dir]), y: s.y + DY[s.dir] };
}

/** Position in distance units; tile centres are at multiples of TILE. */
export function positionOf(s: Swimmer): { x: number; y: number } {
  return { x: s.x * TILE + DX[s.dir] * s.progress, y: s.y * TILE + DY[s.dir] * s.progress };
}
