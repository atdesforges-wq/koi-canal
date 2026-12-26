"use client";

import { DOWN, LEFT, RIGHT, RULES_VERSION, RecordedGame, TICKS_PER_SECOND, UP, type Dir } from "@koi/engine";
import { useCallback, useEffect, useRef, useState, type FormEvent, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from "react";
import { Scene } from "@/lib/scene";
import { Sound } from "@/lib/sound";

type Screen = "title" | "starting" | "playing" | "paused" | "over";
interface Score { id: number; name: string; score: number; level: number }
interface Hud { score: number; lives: number; level: number; ready: boolean }

const STEP = 1000 / TICKS_PER_SECOND;
const SWIPE = 16;
const KEYS: Record<string, Dir> = {
  ArrowUp: UP, ArrowLeft: LEFT, ArrowDown: DOWN, ArrowRight: RIGHT,
  KeyW: UP, KeyA: LEFT, KeyS: DOWN, KeyD: RIGHT,
};
const START_HUD: Hud = { score: 0, lives: 3, level: 1, ready: true };

const store = {
  get(key: string): string | null {
    try { return localStorage.getItem(`koi-canal.${key}`); } catch { return null; }
  },
  set(key: string, value: string): void {
    try { localStorage.setItem(`koi-canal.${key}`, value); } catch { /* Private browsing: nothing is kept. */ }
  },
};

/** Asks the server for a ranked game. Without one the game still plays, but can't be saved. */
async function requestRun(): Promise<{ runId: string | null; seed: number }> {
  try {
    const response = await fetch("/api/runs", { method: "POST", signal: AbortSignal.timeout(4000) });
    const run = await response.json();
    if (response.ok && run.rules === RULES_VERSION) return run;
  } catch { /* Offline or too slow. */ }
  return { runId: null, seed: Math.floor(Math.random() * 2 ** 32) };
}

export function KoiCanal() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const game = useRef<RecordedGame>(null);
  game.current ??= new RecordedGame(1);
  const sound = useRef<Sound>(null);
  sound.current ??= new Sound();
  const screenRef = useRef<Screen>("title");
  const runId = useRef<string | null>(null);

  const [screen, setScreenState] = useState<Screen>("title");
  const [hud, setHud] = useState<Hud>(START_HUD);
  const [best, setBest] = useState(0);
  const [muted, setMuted] = useState(false);
  const [name, setName] = useState("");
  const [scores, setScores] = useState<Score[] | null>(null);
  const [scoresFailed, setScoresFailed] = useState(false);
  const [saving, setSaving] = useState<"no" | "busy" | "done">("no");
  const [saveError, setSaveError] = useState("");
  const [mine, setMine] = useState<{ id: number; rank: number } | null>(null);

  const setScreen = useCallback((next: Screen) => {
    screenRef.current = next;
    setScreenState(next);
  }, []);

  useEffect(() => {
    setBest(Number(store.get("best")) || 0);
    setName(store.get("name") ?? "");
    const quiet = store.get("muted") === "1";
    sound.current!.muted = quiet;
    setMuted(quiet);
    fetch("/api/scores")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`${r.status}`))))
      .then((data) => setScores(data.scores))
      .catch(() => setScoresFailed(true));
  }, []);

  const start = useCallback(async () => {
    if (screenRef.current === "starting" || screenRef.current === "playing") return;
    sound.current!.unlock();
    setScreen("starting");
    const run = await requestRun();
    runId.current = run.runId;
    game.current = new RecordedGame(run.seed);
    setHud(START_HUD);
    setSaving("no");
    setSaveError("");
    setMine(null);
    setScreen("playing");
  }, [setScreen]);

  const togglePause = useCallback(() => {
    if (screenRef.current === "playing") setScreen("paused");
    else if (screenRef.current === "paused") {
      sound.current!.unlock();
      setScreen("playing");
    }
  }, [setScreen]);

  const toggleMute = useCallback(() => {
    const next = !sound.current!.muted;
    sound.current!.muted = next;
    store.set("muted", next ? "1" : "0");
    setMuted(next);
  }, []);

  // The game loop
  useEffect(() => {
    const element = canvas.current!;
    const scene = new Scene(element, matchMedia("(prefers-reduced-motion: reduce)").matches);
    const fit = () => scene.resize(element.clientWidth, Math.min(devicePixelRatio, 3));
    const observer = new ResizeObserver(fit);
    observer.observe(element);
    fit();

    let frame = 0;
    let last = performance.now();
    let owed = 0;
    let shown = "";
    const loop = (now: number) => {
      frame = requestAnimationFrame(loop);
      const g = game.current!;
      // After a long gap (a hidden tab), carry on from where the game was.
      const elapsed = Math.min(now - last, 100);
      last = now;
      if (screenRef.current === "playing") {
        owed += elapsed;
        while (owed >= STEP && g.phase !== "over") {
          owed -= STEP;
          scene.remember(g);
          g.step();
          for (const event of g.events) {
            sound.current!.play(event);
            scene.react(event, g, now);
          }
        }
        const next: Hud = { score: g.score, lives: g.lives, level: g.level, ready: g.phase === "ready" };
        const key = JSON.stringify(next);
        if (key !== shown) {
          shown = key;
          setHud(next);
        }
        if (g.phase === "over") {
          owed = 0;
          setScreen("over");
          setBest((old) => {
            const top = Math.max(old, g.score);
            store.set("best", String(top));
            return top;
          });
        }
      }
      scene.draw(g, Math.min(1, owed / STEP), now);
    };
    frame = requestAnimationFrame(loop);

    const hide = () => {
      if (document.hidden && screenRef.current === "playing") setScreen("paused");
    };
    document.addEventListener("visibilitychange", hide);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      document.removeEventListener("visibilitychange", hide);
    };
  }, [setScreen]);

  const steer = useCallback((dir: Dir) => {
    if (screenRef.current === "playing") game.current!.steer(dir);
  }, []);

  // Keyboard, and swipes anywhere on the page
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.ctrlKey || e.metaKey || e.altKey) return;
      const dir = KEYS[e.code];
      if (dir !== undefined) {
        if (screenRef.current === "playing") e.preventDefault();
        steer(dir);
      } else if (e.code === "KeyP" || e.code === "Escape") togglePause();
      else if (e.code === "KeyM") toggleMute();
      else if ((e.code === "Space" || e.code === "Enter") && !(e.target instanceof HTMLButtonElement)) {
        e.preventDefault();
        if (screenRef.current === "paused") togglePause();
        else void start();
      }
    };
    let from: { id: number; x: number; y: number; arrow: string | null } | null = null;
    // The pad's arrow under a point, as the number of its direction
    const arrowAt = (x: number, y: number) =>
      document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-dir]")?.dataset.dir ?? null;
    const onDown = (e: PointerEvent) => {
      const arrow = arrowAt(e.clientX, e.clientY);
      if (arrow) steer(Number(arrow) as Dir);
      from = { id: e.pointerId, x: e.clientX, y: e.clientY, arrow };
    };
    const onMove = (e: PointerEvent) => {
      if (!from || e.pointerId !== from.id) return;
      if (from.arrow) {
        // A finger that slides from one arrow to another steers again.
        const arrow = arrowAt(e.clientX, e.clientY);
        if (arrow === from.arrow) return;
        if (arrow) {
          steer(Number(arrow) as Dir);
          from = { id: e.pointerId, x: e.clientX, y: e.clientY, arrow };
          return;
        }
      }
      const dx = e.clientX - from.x;
      const dy = e.clientY - from.y;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE) return;
      steer(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? RIGHT : LEFT) : dy > 0 ? DOWN : UP);
      // Start again from here, so one long drag can steer through several turns.
      from = { id: e.pointerId, x: e.clientX, y: e.clientY, arrow: null };
    };
    const onUp = () => { from = null; };
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onDown);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
  }, [start, steer, toggleMute, togglePause]);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (saving !== "no") return;
    setSaving("busy");
    setSaveError("");
    store.set("name", name.trim());
    try {
      const response = await fetch("/api/scores", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ runId: runId.current, name, inputs: game.current!.inputs }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setScores(data.scores);
      setScoresFailed(false);
      setMine({ id: data.id, rank: data.rank });
      setSaving("done");
    } catch (error) {
      setSaving("no");
      setSaveError(error instanceof Error && error.message ? error.message : "The score could not be saved. Try again.");
    }
  };

  const active = screen === "playing" || screen === "paused";

  return (
    <main className={active ? "garden active" : "garden"} data-screen={screen}>
      <header className="masthead">
        <h1>Koi Canal</h1>
        <dl className="tally">
          <div><dt>Score</dt><dd>{hud.score.toLocaleString("en")}</dd></div>
          <div><dt>Best</dt><dd>{Math.max(best, hud.score).toLocaleString("en")}</dd></div>
          <div><dt>Pond</dt><dd>{hud.level}</dd></div>
        </dl>
        <div className="row">
          <Lives count={hud.lives} />
          <div className="controls">
            <button type="button" className="pause" onClick={togglePause} disabled={!active}>
              {screen === "paused" ? "Resume" : "Pause"}
            </button>
            <button type="button" onClick={toggleMute} aria-pressed={muted}>{muted ? "Sound off" : "Sound on"}</button>
          </div>
        </div>
      </header>

      <div className="board">
        <canvas ref={canvas} role="img" aria-label="The garden canals, seen from above" />
        {screen === "playing" && hud.ready && <p className="sign">Pond {hud.level}</p>}
        {(screen === "title" || screen === "starting") && (
          <div className="card">
            <p>Eat every grain of rice. Don’t let the turtles catch you. A lotus sends them into their shells, so you can knock them home for points.</p>
            <button type="button" className="main" onClick={start} disabled={screen === "starting"}>
              {screen === "starting" ? "Filling the pond" : "Start swimming"}
            </button>
            <p className="hint keys">Steer with the arrow keys or WASD</p>
            <p className="hint touch">Swipe anywhere, or use the arrows</p>
          </div>
        )}
        {screen === "paused" && (
          <div className="card">
            <h2>Paused</h2>
            <button type="button" className="main" onClick={togglePause}>Resume</button>
          </div>
        )}
        {screen === "over" && (
          <div className="card">
            <h2>{hud.score.toLocaleString("en")} points</h2>
            {saving === "done" && mine ? (
              <p>Saved. You are number {mine.rank.toLocaleString("en")} on the list.</p>
            ) : runId.current ? (
              <form onSubmit={save}>
                <label htmlFor="name">Your name</label>
                <div className="field">
                  <input id="name" value={name} onChange={(e) => setName(e.target.value)} maxLength={12} required autoComplete="nickname" />
                  <button type="submit" disabled={saving === "busy"}>{saving === "busy" ? "Saving" : "Save score"}</button>
                </div>
                {saveError && <p role="alert" className="error">{saveError}</p>}
              </form>
            ) : (
              <p>The score server could not be reached when this game started, so it can’t go on the list.</p>
            )}
            <button type="button" className="main" onClick={start}>Swim again</button>
          </div>
        )}
      </div>

      {active && (
        <div className="pad" role="group" aria-label="Controls">
          <button type="button" className="plain" {...onTap(toggleMute)} aria-pressed={muted}>{muted ? "Sound off" : "Sound on"}</button>
          <Arrow label="Up" dir={UP} turn={0} steer={steer} />
          <button type="button" className="plain" {...onTap(togglePause)}>{screen === "paused" ? "Resume" : "Pause"}</button>
          <Arrow label="Left" dir={LEFT} turn={270} steer={steer} />
          <Arrow label="Down" dir={DOWN} turn={180} steer={steer} />
          <Arrow label="Right" dir={RIGHT} turn={90} steer={steer} />
        </div>
      )}

      <section className="scores" aria-labelledby="scores-title">
        <h2 id="scores-title">Top scores</h2>
        {scores?.length ? (
          <ol>
            {scores.map((s) => (
              <li key={s.id} className={s.id === mine?.id ? "mine" : undefined}>
                <span className="who">{s.name}</span>
                <span className="points">{s.score.toLocaleString("en")}</span>
              </li>
            ))}
          </ol>
        ) : (
          <p>{scoresFailed ? "The list could not be loaded." : scores ? "No scores yet. The first one is yours to set." : "Loading the list"}</p>
        )}
        <p className="links"><a href="/support">Support</a> <a href="/privacy">Privacy</a></p>
      </section>
    </main>
  );
}

/**
 * Acts when the finger lifts. Chrome sends no click for a tap that follows a swipe,
 * and Pause has to work then too. The click is for presses without a pointer.
 */
function onTap(act: () => void) {
  return {
    onPointerUp: (e: ReactPointerEvent<HTMLElement>) => {
      if (e.currentTarget.contains(document.elementFromPoint(e.clientX, e.clientY))) act();
    },
    onClick: (e: ReactMouseEvent) => { if (e.detail === 0) act(); },
  };
}

/** Touches steer through the page's pointer events. Only a press without a pointer (a screen reader) needs the click. */
function Arrow({ label, dir, turn, steer }: { label: string; dir: Dir; turn: number; steer: (dir: Dir) => void }) {
  return (
    <button type="button" aria-label={label} data-dir={dir} onClick={(e) => e.detail === 0 && steer(dir)}>
      <svg viewBox="0 0 24 24" aria-hidden="true" style={{ rotate: `${turn}deg` }}>
        <path d="M12 5 21 19H3z" fill="currentColor" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
      </svg>
    </button>
  );
}

function Lives({ count }: { count: number }) {
  return (
    <div className="lives" role="img" aria-label={`${count} ${count === 1 ? "life" : "lives"} left`}>
      {Array.from({ length: Math.min(count, 5) }, (_, i) => (
        <svg key={i} viewBox="8 2 16 28" aria-hidden="true">
          <path d="M16 3c5 3 6 9 4.500 15-.8 3-2 5-2.500 6.500L23 29l-7-1.500L9 29l5-4.500C13.500 23 12.300 21 11.500 18 10 12 11 6 16 3z" fill="#fff8ea" stroke="#14313f" strokeWidth="1.500" strokeLinejoin="round" />
          <circle cx="16" cy="9" r="3.200" fill="#e4492b" />
          <path d="M11.700 17c3-2 6-1 8.700 1.500L18.500 23c-3 0-6-2-6.800-6z" fill="#e4492b" />
        </svg>
      ))}
    </div>
  );
}
