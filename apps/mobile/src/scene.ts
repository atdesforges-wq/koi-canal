import {
  COLS, NEST_CENTRE, NEST_EXIT, ROWS, TICKS_PER_SECOND, TILE, TREAT_SPOT, positionOf,
  type Game, type GameEvent, type Swimmer, type Turtle, type TurtleName,
} from "@koi/engine";
import {
  ClipOp, FilterMode, MipmapMode, PaintStyle, Skia, StrokeCap, StrokeJoin,
  type SkCanvas, type SkColor, type SkFont, type SkImage, type SkPath, type SkPathBuilder, type SkPicture,
} from "@shopify/react-native-skia";

/*
 * Draws a Game with Skia. This is apps/web/lib/scene.ts for a native canvas, so
 * a change to how something looks belongs in both. Units are tiles, with (0, 0)
 * at the centre of the top left tile. The scene only reads the game.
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
const DEGREES = 180 / Math.PI;
/** Text is laid out at this size and scaled down, because fonts misbehave below 1. */
export const TEXT_SIZE = 62;

const colors = new Map<string, SkColor>();
function skColor(name: string): SkColor {
  let found = colors.get(name);
  if (!found) colors.set(name, (found = Skia.Color(name)));
  return found;
}

/** The few drawing calls the scene needs, with one paint for fills and one for strokes. */
class Pen {
  alpha = 1;
  private readonly fills = Skia.Paint();
  private readonly strokes = Skia.Paint();

  constructor(public canvas: SkCanvas) {
    this.fills.setAntiAlias(true);
    this.strokes.setAntiAlias(true);
    this.strokes.setStyle(PaintStyle.Stroke);
    this.strokes.setStrokeCap(StrokeCap.Round);
    this.strokes.setStrokeJoin(StrokeJoin.Round);
  }

  filled(color: string) {
    this.fills.setColor(skColor(color));
    if (this.alpha < 1) this.fills.setAlphaf(this.alpha);
    return this.fills;
  }

  stroked(color: string, width: number) {
    this.strokes.setColor(skColor(color));
    if (this.alpha < 1) this.strokes.setAlphaf(this.alpha);
    this.strokes.setStrokeWidth(width);
    return this.strokes;
  }

  /** Draws inside a moved and turned frame, then goes back. */
  within(x: number, y: number, angle: number, draw: () => void): void {
    this.canvas.save();
    this.canvas.translate(x, y);
    if (angle) this.canvas.rotate(angle * DEGREES, 0, 0);
    draw();
    this.canvas.restore();
  }

  dot(x: number, y: number, r: number, color: string): void {
    this.canvas.drawCircle(x, y, r, this.filled(color));
  }

  oval(x: number, y: number, rx: number, ry: number, color: string, edge?: { color: string; width: number }): void {
    const rect = Skia.XYWHRect(x - rx, y - ry, rx * 2, ry * 2);
    this.canvas.drawOval(rect, this.filled(color));
    if (edge) this.canvas.drawOval(rect, this.stroked(edge.color, edge.width));
  }

  shape(color: string, build: (path: SkPathBuilder) => void): void {
    const path = pathOf(build);
    this.canvas.drawPath(path, this.filled(color));
    path.dispose();
  }

  outline(color: string, width: number, build: (path: SkPathBuilder) => void): void {
    const path = pathOf(build);
    this.canvas.drawPath(path, this.stroked(color, width));
    path.dispose();
  }
}

function pathOf(build: (path: SkPathBuilder) => void): SkPath {
  const builder = Skia.PathBuilder.Make();
  build(builder);
  const path = builder.detach();
  builder.dispose();
  return path;
}

export class Scene {
  /** Set once the font has loaded. */
  font: SkFont | null = null;
  calm = false;
  private width = 1;
  private pixelRatio = 1;
  private pen: Pen | null = null;
  private pond: SkImage | null = null;
  private pondKey = "";
  private grains: SkPath | null = null;
  private grainsKey = "";
  private before = new Map<Swimmer, Point>();
  private trail: Point[] = [];
  private turtleAngle = new Map<TurtleName, number>();
  private effects: Effect[] = [];

  resize(width: number, pixelRatio: number): void {
    this.width = width;
    this.pixelRatio = pixelRatio;
  }

  get size(): number {
    return this.width;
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

  /**
   * `alpha` is how far (0..1) the clock is between the last step and the next one.
   * The caller disposes of the picture.
   */
  draw(game: Game, alpha: number, now: number): SkPicture {
    const height = (this.width * ROWS) / COLS;
    const recorder = Skia.PictureRecorder();
    const canvas = recorder.beginRecording(Skia.XYWHRect(0, 0, this.width, height));
    const pen = (this.pen ??= new Pen(canvas));
    pen.canvas = canvas;
    pen.alpha = 1;
    const scale = this.width / COLS;
    canvas.scale(scale, scale);
    canvas.translate(0.5, 0.5);
    this.drawPond(pen, game.maze);
    this.drawFood(pen, game, now);
    if (game.treatTicks > 0) this.drawDragonfly(pen, TREAT_SPOT, now, game.treatTicks);

    if (game.phase !== "cleared") {
      for (const t of game.turtles) {
        const p = this.at(t, alpha);
        this.acrossEdge(p, (q) => this.drawTurtle(pen, t, q, game, now));
      }
    }
    const koi = this.at(game.koi, alpha);
    this.follow(koi);
    if (game.phase !== "over") {
      pen.alpha = game.phase === "caught" ? Math.max(0, game.phaseTicks / 100) : 1;
      this.acrossEdge(koi, (q) => this.drawKoi(pen, game, q.x - koi.x, now));
      pen.alpha = 1;
    }
    this.drawEffects(pen, now);
    const picture = recorder.finishRecordingAsPicture();
    recorder.dispose();
    return picture;
  }

  // --- the garden -----------------------------------------------------------

  /** The garden is painted once for each maze and size, then shown as a picture. */
  private drawPond(pen: Pen, maze: readonly string[]): void {
    const width = Math.max(COLS, Math.round(this.width * this.pixelRatio));
    const height = Math.round((width * ROWS) / COLS);
    const key = `${width}:${maze.join("")}`;
    if (key !== this.pondKey) {
      const surface = Skia.Surface.Make(width, height);
      if (!surface) return;
      this.pondKey = key;
      const canvas = surface.getCanvas();
      canvas.scale(width / COLS, width / COLS);
      canvas.translate(0.5, 0.5);
      paintPond(new Pen(canvas), maze);
      surface.flush();
      this.pond?.dispose();
      this.pond = surface.makeImageSnapshot();
      surface.dispose();
    }
    pen.canvas.drawImageRectOptions(
      this.pond!,
      Skia.XYWHRect(0, 0, width, height),
      Skia.XYWHRect(-0.5, -0.5, COLS, ROWS),
      FilterMode.Linear, MipmapMode.None, pen.filled("#ffffff"),
    );
  }

  private drawFood(pen: Pen, game: Game, now: number): void {
    const key = `${game.seed}:${game.level}:${game.foodLeft}`;
    if (key !== this.grainsKey) {
      this.grainsKey = key;
      this.grains?.dispose();
      this.grains = pathOf((path) => {
        for (let y = 0; y < ROWS; y++) {
          for (let x = 0; x < COLS; x++) {
            if (game.food[y * COLS + x] !== 1) continue;
            const turn = Skia.Matrix().translate(x, y).rotate(((x * 7 + y * 13) % 12) * 0.52);
            path.addPath(GRAIN(), turn);
          }
        }
      });
    }
    pen.canvas.drawPath(this.grains!, pen.filled(RICE));
    for (let i = 0; i < game.food.length; i++) {
      if (game.food[i] === 2) this.drawLotus(pen, i % COLS, Math.floor(i / COLS), now);
    }
  }

  private drawLotus(pen: Pen, x: number, y: number, now: number): void {
    pen.within(x, y, 0, () => {
      pen.shape(PAD, (path) => {
        path.moveTo(0, 0);
        path.arcToOval(Skia.XYWHRect(-0.42, -0.42, 0.84, 0.84), 0.5 * DEGREES, 360 - 0.45 * DEGREES, false);
        path.close();
      });
      const swell = this.calm ? 1 : 1 + Math.sin(now / 260) * 0.07;
      pen.canvas.scale(swell, swell);
      for (const [count, reach, width, color] of [[8, 0.21, 0.09, LOTUS], [5, 0.12, 0.07, "#ffd3de"]] as const) {
        for (let i = 0; i < count; i++) {
          pen.within(0, 0, (i / count) * Math.PI * 2, () => pen.oval(reach, 0, 0.15, width, color));
        }
      }
      pen.dot(0, 0, 0.07, "#f2b52e");
    });
  }

  private drawDragonfly(pen: Pen, { x, y }: Point, now: number, ticksLeft: number): void {
    if (ticksLeft < 120 && ticksLeft % 20 < 8) return;
    pen.within(x, y + (this.calm ? 0 : Math.sin(now / 300) * 0.06), -0.6, () => {
      const beat = this.calm ? 1 : 0.75 + Math.abs(Math.sin(now / 45)) * 0.25;
      for (const side of [-1, 1]) {
        for (const [at, lean] of [[-0.12, -0.25], [0.04, 0.2]] as const) {
          pen.within(at, side * 0.24 * beat, side * lean, () => pen.oval(0, 0, 0.09, 0.24 * beat, "rgba(255,255,255,0.75)"));
        }
      }
      pen.canvas.drawLine(-0.2, 0, 0.42, 0, pen.stroked(KOI_PATCH, 0.1));
      pen.dot(-0.25, 0, 0.1, KOI_PATCH);
    });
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

  private drawKoi(pen: Pen, game: Game, shift: number, now: number): void {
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

    pen.within(shift, 0, 0, () => {
      // Fins
      const fin = "rgba(255,226,205,0.8)";
      const flap = Math.sin(beat * 0.5) * 0.05;
      for (const s of [-1, 1]) {
        const from = side(3, s, -0.06);
        const bend = side(3, s, 0.17);
        const tip = side(5, s, 0.2 + flap * s);
        const to = side(5, s, -0.06);
        pen.shape(fin, (path) => {
          path.moveTo(from.x, from.y).quadTo(bend.x, bend.y, tip.x, tip.y).lineTo(to.x, to.y).close();
        });
      }
      // Tail
      const end = spine.at(-1)!;
      const before = spine.at(-3)!;
      const tail = Math.atan2(end.y - before.y, end.x - before.x);
      const fan = (turn: number, r: number) => ({ x: end.x + Math.cos(tail + turn) * r, y: end.y + Math.sin(tail + turn) * r });
      const [left, notch, right] = [fan(0.65, 0.36), fan(0, 0.17), fan(-0.65, 0.36)];
      pen.shape(fin, (path) => {
        path.moveTo(before.x, before.y).lineTo(left.x, left.y).quadTo(notch.x, notch.y, right.x, right.y).close();
      });

      // Body
      const outline = [
        ...spine.map((_, i) => side(i, 1)),
        ...spine.map((_, i) => side(spine.length - 1 - i, -1)),
      ];
      const body = pathOf((path) => {
        const last = outline.at(-1)!;
        const first = outline[0]!;
        path.moveTo((last.x + first.x) / 2, (last.y + first.y) / 2);
        outline.forEach((p, i) => {
          const next = outline[(i + 1) % outline.length]!;
          path.quadTo(p.x, p.y, (p.x + next.x) / 2, (p.y + next.y) / 2);
        });
        path.close();
      });
      pen.canvas.drawPath(body, pen.stroked(INK, 0.07));
      pen.canvas.drawPath(body, pen.filled(KOI));
      pen.canvas.save();
      pen.canvas.clipPath(body, ClipOp.Intersect, true);
      for (const [i, s, r] of [[1, 0, 0.16], [4, 0.6, 0.24], [5, 0.1, 0.17], [8, -0.3, 0.13]] as const) {
        pen.dot(spine[i]!.x + normals[i]!.x * s * 0.27, spine[i]!.y + normals[i]!.y * s * 0.27, r, KOI_PATCH);
      }
      pen.canvas.restore();
      body.dispose();
      for (const s of [-1, 1]) {
        const eye = side(1, s, -0.05);
        pen.dot(eye.x, eye.y, 0.045, INK);
      }
    });
  }

  private drawTurtle(pen: Pen, t: Turtle, p: Point, game: Game, now: number): void {
    const goal = HEADING[t.dir]!;
    let angle = this.turtleAngle.get(t.name) ?? goal;
    const turn = Math.atan2(Math.sin(goal - angle), Math.cos(goal - angle));
    angle += turn * 0.22;
    this.turtleAngle.set(t.name, angle);

    if (t.state === "sunk") {
      // Deep under water: only bubbles and eyes show.
      pen.within(p.x, p.y, angle, () => {
        pen.dot(0, 0, 0.32, "rgba(12,38,52,0.55)");
        drawEyes(pen, 0.12, 0.13, 0.1);
        for (let i = 0; i < 3; i++) {
          const drift = (now / 500 + i / 3) % 1;
          pen.dot(-0.35 - drift * 0.5, Math.sin(i * 2.4) * 0.14, 0.07 * (1 - drift), "rgba(241,240,223,0.7)");
        }
      });
      return;
    }

    let { shell, plate } = SHELLS[t.name];
    let facing = angle;
    if (t.shelled) {
      const ending = game.shellTicks < 2 * TICKS_PER_SECOND && game.shellTicks % 24 < 12;
      if (!ending) [shell, plate] = ["#dfe5dc", "#8ba0a0"];
      facing = this.calm ? 0 : now / 420;
    }
    pen.within(p.x, p.y, facing, () => {
      if (!t.shelled) {
        const paddle = Math.sin(now / 85) * 0.35;
        const edge = { color: INK, width: 0.05 };
        for (const s of [-1, 1]) {
          for (const [x, lean, size] of [[0.2, -0.7, 0.2], [-0.24, 0.7, 0.15]] as const) {
            pen.within(x, s * 0.27, s * (Math.PI / 2 + lean + paddle * (lean > 0 ? -1 : 1)), () =>
              pen.oval(size * 0.7, 0, size, 0.085, plate, edge));
          }
        }
        pen.oval(0.4, 0, 0.18, 0.155, plate, edge);
        drawEyes(pen, 0.45, 0.1, 0.07);
      }
      pen.oval(-0.03, 0, 0.37, 0.33, shell, { color: INK, width: 0.065 });
      // One six-sided plate with seams out to the rim.
      pen.outline(plate, 0.055, (path) => {
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          const [cx, cy] = [Math.cos(a), Math.sin(a)];
          const [nx, ny] = [Math.cos(a + Math.PI / 3), Math.sin(a + Math.PI / 3)];
          path.moveTo(nx * 0.17 - 0.03, ny * 0.17);
          path.lineTo(cx * 0.17 - 0.03, cy * 0.17);
          path.lineTo(cx * 0.3 - 0.03, cy * 0.27);
        }
      });
    });
  }

  private drawEffects(pen: Pen, now: number): void {
    this.effects = this.effects.filter((e) => now - e.at < 900);
    for (const e of this.effects) {
      const age = (now - e.at) / 900;
      if (age < 0) continue;
      if (e.kind === "ring") {
        if (this.calm) continue;
        pen.alpha = 1 - age;
        pen.canvas.drawCircle(e.x, e.y, 0.3 + e.size * (1 - (1 - age) ** 2), pen.stroked(e.color, 0.1 * (1 - age) + 0.02));
      } else if (this.font) {
        const { font } = this;
        const size = 0.62 / TEXT_SIZE;
        const x = Math.min(COLS - 2, Math.max(1, e.x));
        const wide = font.measureText(e.text).width;
        pen.alpha = Math.min(1, (1 - age) * 2);
        pen.within(x, e.y - age * 0.5, 0, () => {
          pen.canvas.scale(size, size);
          pen.canvas.drawText(e.text, -wide / 2, TEXT_SIZE * 0.36, pen.stroked(INK, 0.18 / size), font);
          pen.canvas.drawText(e.text, -wide / 2, TEXT_SIZE * 0.36, pen.filled(STONE), font);
        });
      }
    }
    pen.alpha = 1;
  }
}

let grain: SkPath | undefined;
const GRAIN = () => (grain ??= pathOf((path) => path.addOval(Skia.XYWHRect(-0.13, -0.08, 0.26, 0.16))));

function drawEyes(pen: Pen, x: number, y: number, r: number): void {
  for (const s of [-1, 1]) {
    pen.dot(x, y * s, r, "#ffffff");
    pen.dot(x + r * 0.35, y * s, r * 0.55, INK);
  }
}

/** Raked sand, stone edging and water, all from one line drawn along the canals. */
function paintPond(pen: Pen, maze: readonly string[]): void {
  const water = (x: number, y: number) => {
    const t = maze[y]?.[x];
    return t !== undefined && t !== "#" && t !== "-" && t !== "n";
  };
  const canals = pathOf((path) => {
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        if (!water(x, y)) continue;
        if (water(x + 1, y)) path.moveTo(x, y).lineTo(x + 1, y);
        if (water(x, y + 1)) path.moveTo(x, y).lineTo(x, y + 1);
        if (x === 0) path.moveTo(-2, y).lineTo(0, y);
        if (x === COLS - 1) path.moveTo(x, y).lineTo(x + 2, y);
      }
    }
  });
  const all = pathOf((path) => {
    path.addPath(canals);
    path.moveTo(NEST_CENTRE.x - 1, NEST_CENTRE.y).lineTo(NEST_CENTRE.x + 1, NEST_CENTRE.y);
    path.moveTo(NEST_CENTRE.x, NEST_CENTRE.y).lineTo(NEST_EXIT.x, NEST_EXIT.y);
  });

  const { canvas } = pen;
  canvas.drawRect(Skia.XYWHRect(-1, -1, COLS + 1, ROWS + 1), pen.filled(SAND));
  const stroke = (path: SkPath, width: number, color: string) => canvas.drawPath(path, pen.stroked(color, width));
  for (let width = 2.8; width > 1.1; width -= 0.28) {
    stroke(all, width, RAKE);
    stroke(all, width - 0.09, SAND);
  }
  stroke(all, 1.02, INK);
  stroke(all, 0.94, STONE);
  stroke(all, 0.84, DEEP);
  stroke(canals, 0.72, WATER);

  // Still glints on the water
  pen.outline(GLINT, 0.045, (path) => {
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        if (!water(x, y) || (x * 31 + y * 17) % 5 > 1) continue;
        const shift = ((x * 13 + y * 7) % 5) * 0.06 - 0.12;
        path.addArc(Skia.XYWHRect(x + shift - 0.2, y + 0.13, 0.4, 0.4), 225, 90);
      }
    }
  });

  // Bamboo gate
  const x = NEST_EXIT.x;
  const y = NEST_EXIT.y + 1;
  canvas.drawLine(x - 0.45, y, x + 0.45, y, pen.stroked(INK, 0.24));
  canvas.drawLine(x - 0.45, y, x + 0.45, y, pen.stroked("#d8b25c", 0.15));
}
