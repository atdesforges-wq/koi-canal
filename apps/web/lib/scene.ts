import {
  COLS, NEST_CENTRE, NEST_EXIT, ROWS, TICKS_PER_SECOND, TILE, TREAT_SPOT, positionOf,
  type Game, type GameEvent, type Swimmer, type Turtle, type TurtleName,
} from "@koi/engine";

/*
 * Draws a Game on a canvas. Units are tiles, with (0, 0) at the centre of the
 * top left tile. The scene only reads the game and never changes it.
 */
const INK = "#14313f";
const SAND = "#cdd5bd";
const RAKE = "#b7c2a5";
const STONE = "#f1f0df";
const DEEP = "#143c52";
const WATER = "#1f5a75";
const GLINT = "#2f7490";
const RICE = "#fff3cf";
const KOI = "#fff8ea";
const KOI_PATCH = "#e4492b";
const LOTUS = "#f79ab4";
const PAD = "#6fa15a";
const SHELLS: Record<TurtleName, { shell: string; plate: string }> = {
  dash: { shell: "#f2b52e", plate: "#b97a10" },
  lurk: { shell: "#c3a1ee", plate: "#7f5bb5" },
  drift: { shell: "#9ad46a", plate: "#548a30" },
  mope: { shell: "#86d3e8", plate: "#3d8ea8" },
};

interface Point { x: number; y: number }
type Effect =
  | { kind: "ring"; x: number; y: number; at: number; size: number; color: string }
  | { kind: "points"; x: number; y: number; at: number; text: string };

const NECK = 0.3;
const SPINE_STEP = 0.125;
const SPINE_WIDTH = [0.11, 0.2, 0.255, 0.27, 0.255, 0.215, 0.165, 0.115, 0.075, 0.05];
const HEADING = [-Math.PI / 2, Math.PI, Math.PI / 2, 0];

export class Scene {
  private readonly ctx: CanvasRenderingContext2D;
  private scale = 1;
  private pond: HTMLCanvasElement | null = null;
  private pondKey = "";
  private before = new Map<Swimmer, Point>();
  private trail: Point[] = [];
  private turtleAngle = new Map<TurtleName, number>();
  private effects: Effect[] = [];

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly calm: boolean,
  ) {
    this.ctx = canvas.getContext("2d")!;
  }

  resize(cssWidth: number, pixelRatio: number): void {
    const width = Math.max(COLS, Math.round(cssWidth * pixelRatio));
    if (this.canvas.width === width && this.scale === width / COLS) return;
    this.canvas.width = width;
    this.canvas.height = Math.round((width * ROWS) / COLS);
    this.scale = width / COLS;
    this.pondKey = "";
  }

  /** Call just before game.step(), so that frames between steps can be drawn smoothly. */
  remember(game: Game): void {
    this.before.clear();
    for (const s of [game.koi, ...game.turtles]) this.before.set(s, positionOf(s));
  }

  react(event: GameEvent, game: Game, now: number): void {
    const koi = positionOf(game.koi);
    const ring = (size: number, color: string, delay = 0) =>
      this.effects.push({ kind: "ring", x: koi.x / TILE, y: koi.y / TILE, at: now + delay, size, color });
    if (event.type === "lotus") ring(3.2, LOTUS);
    if (event.type === "caught") [0, 160, 320].forEach((d) => ring(1.8, STONE, d));
    if (event.type === "bump" || event.type === "treat") {
      this.effects.push({ kind: "points", x: event.x / TILE, y: event.y / TILE, at: now, text: `${event.points}` });
      if (event.type === "bump") ring(1.6, STONE);
    }
  }

  /** `alpha` is how far (0..1) the clock is between the last step and the next one. */
  draw(game: Game, alpha: number, now: number): void {
    const { ctx } = this;
    this.drawPond(game.maze);
    ctx.setTransform(this.scale, 0, 0, this.scale, this.scale / 2, this.scale / 2);
    ctx.lineJoin = ctx.lineCap = "round";

    this.drawFood(game, now);
    if (game.treatTicks > 0) this.drawDragonfly(TREAT_SPOT, now, game.treatTicks);

    if (game.phase !== "cleared") {
      for (const t of game.turtles) {
        const p = this.at(t, alpha);
        this.acrossEdge(p, (q) => this.drawTurtle(t, q, game, now));
      }
    }
    const koi = this.at(game.koi, alpha);
    this.follow(koi);
    if (game.phase !== "over") {
      const fade = game.phase === "caught" ? Math.max(0, game.phaseTicks / 100) : 1;
      ctx.globalAlpha = fade;
      this.acrossEdge(koi, (q) => this.drawKoi(game, q.x - koi.x, now));
      ctx.globalAlpha = 1;
    }
    this.drawEffects(now);
  }

  // --- the garden -----------------------------------------------------------

  private drawPond(maze: readonly string[]): void {
    const { canvas, ctx } = this;
    const key = `${canvas.width}:${maze.join("")}`;
    if (key !== this.pondKey) {
      this.pondKey = key;
      this.pond ??= document.createElement("canvas");
      this.pond.width = canvas.width;
      this.pond.height = canvas.height;
      const c = this.pond.getContext("2d")!;
      c.setTransform(this.scale, 0, 0, this.scale, this.scale / 2, this.scale / 2);
      paintPond(c, maze);
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(this.pond!, 0, 0);
  }

  private drawFood(game: Game, now: number): void {
    const { ctx } = this;
    ctx.fillStyle = RICE;
    ctx.beginPath();
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        if (game.food[y * COLS + x] !== 1) continue;
        const tilt = ((x * 7 + y * 13) % 12) * 0.52;
        ctx.moveTo(x + Math.cos(tilt) * 0.13, y + Math.sin(tilt) * 0.13);
        ctx.ellipse(x, y, 0.13, 0.08, tilt, 0, Math.PI * 2);
      }
    }
    ctx.fill();
    for (let i = 0; i < game.food.length; i++) {
      if (game.food[i] === 2) this.drawLotus(i % COLS, Math.floor(i / COLS), now);
    }
  }

  private drawLotus(x: number, y: number, now: number): void {
    const { ctx } = this;
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = PAD;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, 0.42, 0.5, Math.PI * 2 + 0.05);
    ctx.fill();
    const swell = this.calm ? 1 : 1 + Math.sin(now / 260) * 0.07;
    ctx.scale(swell, swell);
    for (const [count, reach, width, color] of [[8, 0.21, 0.09, LOTUS], [5, 0.12, 0.07, "#ffd3de"]] as const) {
      ctx.fillStyle = color;
      for (let i = 0; i < count; i++) {
        ctx.save();
        ctx.rotate((i / count) * Math.PI * 2);
        ctx.beginPath();
        ctx.ellipse(reach, 0, 0.15, width, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
    ctx.fillStyle = "#f2b52e";
    ctx.beginPath();
    ctx.arc(0, 0, 0.07, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawDragonfly({ x, y }: Point, now: number, ticksLeft: number): void {
    const { ctx } = this;
    if (ticksLeft < 120 && ticksLeft % 20 < 8) return;
    ctx.save();
    ctx.translate(x, y + (this.calm ? 0 : Math.sin(now / 300) * 0.06));
    ctx.rotate(-0.6);
    const beat = this.calm ? 1 : 0.75 + Math.abs(Math.sin(now / 45)) * 0.25;
    ctx.fillStyle = "rgba(255,255,255,.75)";
    for (const side of [-1, 1]) {
      for (const [at, lean] of [[-0.12, -0.25], [0.04, 0.2]] as const) {
        ctx.beginPath();
        ctx.ellipse(at, side * 0.24 * beat, 0.09, 0.24 * beat, side * lean, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.strokeStyle = KOI_PATCH;
    ctx.lineWidth = 0.1;
    ctx.beginPath();
    ctx.moveTo(-0.2, 0);
    ctx.lineTo(0.42, 0);
    ctx.stroke();
    ctx.fillStyle = KOI_PATCH;
    ctx.beginPath();
    ctx.arc(-0.25, 0, 0.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // --- swimmers ---------------------------------------------------------------

  private at(s: Swimmer, alpha: number): Point {
    const p = positionOf(s);
    const q = this.before.get(s) ?? p;
    const jumped = Math.abs(p.x - q.x) + Math.abs(p.y - q.y) > TILE;
    if (jumped) return { x: p.x / TILE, y: p.y / TILE };
    return { x: (q.x + (p.x - q.x) * alpha) / TILE, y: (q.y + (p.y - q.y) * alpha) / TILE };
  }

  /** Draws a second copy while something swims out of one side and in at the other. */
  private acrossEdge(p: Point, draw: (p: Point) => void): void {
    draw(p);
    if (p.x < 1.5) draw({ x: p.x + COLS, y: p.y });
    if (p.x > COLS - 2.5) draw({ x: p.x - COLS, y: p.y });
  }

  /** Keeps the koi's recent path, so that its body bends around corners. */
  private follow(head: Point): void {
    const last = this.trail[0];
    if (last) {
      const dx = head.x - last.x;
      if (Math.abs(dx) > COLS - 2) {
        for (const p of this.trail) p.x += Math.sign(dx) * COLS;
      } else if (Math.hypot(dx, head.y - last.y) > 1.5) {
        this.trail = [];
      }
    }
    if (!this.trail.length) this.trail = [{ ...head }, { x: head.x + 2, y: head.y }];
    else if (Math.hypot(head.x - this.trail[0]!.x, head.y - this.trail[0]!.y) > 0.001) this.trail.unshift({ ...head });
    if (this.trail.length > 90) this.trail.length = 90;
  }

  private alongTrail(distance: number): Point {
    let left = distance;
    for (let i = 1; i < this.trail.length; i++) {
      const a = this.trail[i - 1]!;
      const b = this.trail[i]!;
      const length = Math.hypot(b.x - a.x, b.y - a.y);
      if (length >= left && length > 0) {
        return { x: a.x + ((b.x - a.x) * left) / length, y: a.y + ((b.y - a.y) * left) / length };
      }
      left -= length;
    }
    return { ...this.trail.at(-1)! };
  }

  private drawKoi(game: Game, shift: number, now: number): void {
    const { ctx } = this;
    const head = this.alongTrail(0);
    const neck = this.alongTrail(NECK);
    const reach = Math.hypot(head.x - neck.x, head.y - neck.y) || 1;
    const forward = { x: (head.x - neck.x) / reach, y: (head.y - neck.y) / reach };

    const spine: Point[] = SPINE_WIDTH.map((_, i) => {
      const d = i * SPINE_STEP - NECK;
      return d <= 0 ? { x: head.x - forward.x * d, y: head.y - forward.y * d } : this.alongTrail(d);
    });
    const normals = spine.map((_, i) => {
      const a = spine[Math.max(0, i - 1)]!;
      const b = spine[Math.min(spine.length - 1, i + 1)]!;
      const length = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      return { x: -(a.y - b.y) / length, y: (a.x - b.x) / length };
    });
    const beat = now / (game.koi.moving && game.phase === "playing" ? 55 : 190);
    spine.forEach((p, i) => {
      const sway = Math.sin(beat - i * 0.65) * 0.012 * i;
      p.x += normals[i]!.x * sway;
      p.y += normals[i]!.y * sway;
    });
    const side = (i: number, s: number, extra = 0): Point => ({
      x: spine[i]!.x + normals[i]!.x * s * (SPINE_WIDTH[i]! + extra),
      y: spine[i]!.y + normals[i]!.y * s * (SPINE_WIDTH[i]! + extra),
    });

    ctx.save();
    ctx.translate(shift, 0);

    // Fins
    ctx.fillStyle = "rgba(255,226,205,.8)";
    const flap = Math.sin(beat * 0.5) * 0.05;
    for (const s of [-1, 1]) {
      const from = side(3, s, -0.06);
      const tip = side(5, s, 0.2 + flap * s);
      const to = side(5, s, -0.06);
      ctx.beginPath();
      ctx.moveTo(from.x, from.y);
      ctx.quadraticCurveTo(side(3, s, 0.17).x, side(3, s, 0.17).y, tip.x, tip.y);
      ctx.lineTo(to.x, to.y);
      ctx.fill();
    }
    // Tail
    const end = spine.at(-1)!;
    const before = spine.at(-3)!;
    const tail = Math.atan2(end.y - before.y, end.x - before.x);
    const fan = (turn: number, r: number) => ({ x: end.x + Math.cos(tail + turn) * r, y: end.y + Math.sin(tail + turn) * r });
    const [left, notch, right] = [fan(0.65, 0.36), fan(0, 0.17), fan(-0.65, 0.36)];
    ctx.beginPath();
    ctx.moveTo(before.x, before.y);
    ctx.lineTo(left.x, left.y);
    ctx.quadraticCurveTo(notch.x, notch.y, right.x, right.y);
    ctx.closePath();
    ctx.fill();

    // Body
    const outline = [
      ...spine.map((_, i) => side(i, 1)),
      ...spine.map((_, i) => side(spine.length - 1 - i, -1)),
    ];
    const body = new Path2D();
    const middle = (a: Point, b: Point) => [(a.x + b.x) / 2, (a.y + b.y) / 2] as const;
    body.moveTo(...middle(outline.at(-1)!, outline[0]!));
    outline.forEach((p, i) => body.quadraticCurveTo(p.x, p.y, ...middle(p, outline[(i + 1) % outline.length]!)));
    body.closePath();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 0.07;
    ctx.stroke(body);
    ctx.fillStyle = KOI;
    ctx.fill(body);
    ctx.save();
    ctx.clip(body);
    ctx.fillStyle = KOI_PATCH;
    for (const [i, s, r] of [[1, 0, 0.16], [4, 0.6, 0.24], [5, 0.1, 0.17], [8, -0.3, 0.13]] as const) {
      ctx.beginPath();
      ctx.arc(spine[i]!.x + normals[i]!.x * s * 0.27, spine[i]!.y + normals[i]!.y * s * 0.27, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    ctx.fillStyle = INK;
    for (const s of [-1, 1]) {
      const eye = side(1, s, -0.05);
      ctx.beginPath();
      ctx.arc(eye.x, eye.y, 0.045, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawTurtle(t: Turtle, p: Point, game: Game, now: number): void {
    const { ctx } = this;
    const goal = HEADING[t.dir]!;
    let angle = this.turtleAngle.get(t.name) ?? goal;
    const turn = Math.atan2(Math.sin(goal - angle), Math.cos(goal - angle));
    angle += turn * 0.22;
    this.turtleAngle.set(t.name, angle);

    ctx.save();
    ctx.translate(p.x, p.y);

    if (t.state === "sunk") {
      // Deep under water: only bubbles and eyes show.
      ctx.fillStyle = "rgba(12,38,52,.55)";
      ctx.beginPath();
      ctx.arc(0, 0, 0.32, 0, Math.PI * 2);
      ctx.fill();
      ctx.rotate(angle);
      this.drawEyes(0.12, 0.13, 0.1);
      ctx.fillStyle = "rgba(241,240,223,.7)";
      for (let i = 0; i < 3; i++) {
        const drift = (now / 500 + i / 3) % 1;
        ctx.beginPath();
        ctx.arc(-0.35 - drift * 0.5, Math.sin(i * 2.4) * 0.14, 0.07 * (1 - drift), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      return;
    }

    let { shell, plate } = SHELLS[t.name];
    if (t.shelled) {
      const ending = game.shellTicks < 2 * TICKS_PER_SECOND && game.shellTicks % 24 < 12;
      if (!ending) [shell, plate] = ["#dfe5dc", "#8ba0a0"];
      ctx.rotate(this.calm ? 0 : now / 420);
    } else {
      ctx.rotate(angle);
      const paddle = Math.sin(now / 85) * 0.35;
      ctx.fillStyle = plate;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 0.05;
      for (const s of [-1, 1]) {
        for (const [x, lean, size] of [[0.2, -0.7, 0.2], [-0.24, 0.7, 0.15]] as const) {
          ctx.save();
          ctx.translate(x, s * 0.27);
          ctx.rotate(s * (Math.PI / 2 + lean + paddle * (lean > 0 ? -1 : 1)));
          ctx.beginPath();
          ctx.ellipse(size * 0.7, 0, size, 0.085, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }
      }
      ctx.beginPath();
      ctx.ellipse(0.4, 0, 0.18, 0.155, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      this.drawEyes(0.45, 0.1, 0.07);
    }

    ctx.fillStyle = shell;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 0.065;
    ctx.beginPath();
    ctx.ellipse(-0.03, 0, 0.37, 0.33, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // One six-sided plate with seams out to the rim.
    ctx.strokeStyle = plate;
    ctx.lineWidth = 0.055;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const [cx, cy] = [Math.cos(a), Math.sin(a)];
      const [nx, ny] = [Math.cos(a + Math.PI / 3), Math.sin(a + Math.PI / 3)];
      ctx.moveTo(nx * 0.17 - 0.03, ny * 0.17);
      ctx.lineTo(cx * 0.17 - 0.03, cy * 0.17);
      ctx.lineTo(cx * 0.3 - 0.03, cy * 0.27);
    }
    ctx.stroke();
    ctx.restore();
  }

  private drawEyes(x: number, y: number, r: number): void {
    const { ctx } = this;
    for (const s of [-1, 1]) {
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      ctx.arc(x, y * s, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.arc(x + r * 0.35, y * s, r * 0.55, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawEffects(now: number): void {
    const { ctx } = this;
    this.effects = this.effects.filter((e) => now - e.at < 900);
    for (const e of this.effects) {
      const age = (now - e.at) / 900;
      if (age < 0) continue;
      ctx.globalAlpha = 1 - age;
      if (e.kind === "ring") {
        if (!this.calm) {
          ctx.strokeStyle = e.color;
          ctx.lineWidth = 0.1 * (1 - age) + 0.02;
          ctx.beginPath();
          ctx.arc(e.x, e.y, 0.3 + e.size * (1 - (1 - age) ** 2), 0, Math.PI * 2);
          ctx.stroke();
        }
      } else {
        ctx.globalAlpha = Math.min(1, (1 - age) * 2);
        ctx.font = `0.62px "Dela Gothic One", sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.lineWidth = 0.18;
        ctx.strokeStyle = INK;
        ctx.fillStyle = STONE;
        const x = Math.min(COLS - 2, Math.max(1, e.x));
        ctx.strokeText(e.text, x, e.y - age * 0.5);
        ctx.fillText(e.text, x, e.y - age * 0.5);
      }
    }
    ctx.globalAlpha = 1;
  }
}

/** Raked sand, stone edging and water, all from one line drawn along the canals. */
function paintPond(c: CanvasRenderingContext2D, maze: readonly string[]): void {
  const canals = new Path2D();
  const water = (x: number, y: number) => {
    const t = maze[y]?.[x];
    return t !== undefined && t !== "#" && t !== "-" && t !== "n";
  };
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      if (!water(x, y)) continue;
      if (water(x + 1, y)) line(canals, x, y, x + 1, y);
      if (water(x, y + 1)) line(canals, x, y, x, y + 1);
      if (x === 0) line(canals, -2, y, 0, y);
      if (x === COLS - 1) line(canals, x, y, x + 2, y);
    }
  }
  const nest = new Path2D();
  line(nest, NEST_CENTRE.x - 1, NEST_CENTRE.y, NEST_CENTRE.x + 1, NEST_CENTRE.y);
  line(nest, NEST_CENTRE.x, NEST_CENTRE.y, NEST_EXIT.x, NEST_EXIT.y);
  const all = new Path2D();
  all.addPath(canals);
  all.addPath(nest);

  c.lineJoin = c.lineCap = "round";
  c.fillStyle = SAND;
  c.fillRect(-1, -1, COLS + 1, ROWS + 1);
  const stroke = (path: Path2D, width: number, color: string) => {
    c.strokeStyle = color;
    c.lineWidth = width;
    c.stroke(path);
  };
  for (let width = 2.8; width > 1.1; width -= 0.28) {
    stroke(all, width, RAKE);
    stroke(all, width - 0.09, SAND);
  }
  stroke(all, 1.02, INK);
  stroke(all, 0.94, STONE);
  stroke(all, 0.84, DEEP);
  stroke(canals, 0.72, WATER);

  // Still glints on the water
  c.strokeStyle = GLINT;
  c.lineWidth = 0.045;
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      if (!water(x, y) || (x * 31 + y * 17) % 5 > 1) continue;
      const shift = ((x * 13 + y * 7) % 5) * 0.06 - 0.12;
      c.beginPath();
      c.arc(x + shift, y + 0.33, 0.2, Math.PI * 1.25, Math.PI * 1.75);
      c.stroke();
    }
  }

  // Bamboo gate
  const x = NEST_EXIT.x;
  const y = NEST_EXIT.y + 1;
  for (const [width, color] of [[0.24, INK], [0.15, "#d8b25c"]] as const) {
    c.strokeStyle = color;
    c.lineWidth = width;
    c.beginPath();
    c.moveTo(x - 0.45, y);
    c.lineTo(x + 0.45, y);
    c.stroke();
  }
}

function line(path: Path2D, x1: number, y1: number, x2: number, y2: number): void {
  path.moveTo(x1, y1);
  path.lineTo(x2, y2);
}
