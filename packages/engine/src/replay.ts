import { Game, TICKS_PER_SECOND, type Dir } from "./game";

/** [tick the game was on, direction]. Applied before that tick's step(). */
export type InputLog = [tick: number, dir: Dir][];

export const MAX_INPUTS = 40_000;
export const MAX_TICKS = 2 * 60 * 60 * TICKS_PER_SECOND;

/** A game that remembers its steering, so that the server can play it again. */
export class RecordedGame extends Game {
  readonly inputs: InputLog = [];

  override steer(dir: Dir): void {
    if (this.koi.wanted === dir || this.phase === "over") return;
    this.inputs.push([this.tick, dir]);
    super.steer(dir);
  }
}

export function parseInputLog(value: unknown): InputLog | null {
  if (!Array.isArray(value) || value.length > MAX_INPUTS) return null;
  let last = 0;
  for (const entry of value) {
    if (!Array.isArray(entry) || entry.length !== 2) return null;
    const [tick, dir] = entry;
    if (!Number.isInteger(tick) || tick < last || tick > MAX_TICKS) return null;
    if (!Number.isInteger(dir) || dir < 0 || dir > 3) return null;
    last = tick;
  }
  return value as InputLog;
}

/** Plays a finished game again. Returns null if it never reaches game over. */
export function replay(
  seed: number,
  inputs: InputLog,
  maxTicks = MAX_TICKS,
): { score: number; level: number; ticks: number } | null {
  const game = new Game(seed);
  let next = 0;
  while (game.phase !== "over") {
    if (game.tick >= maxTicks) return null;
    while (next < inputs.length && inputs[next]![0] === game.tick) game.steer(inputs[next++]![1]);
    game.step();
  }
  return { score: game.score, level: game.level, ticks: game.tick };
}
