import { requireOptionalNativeModule, type NativeModule } from "expo";
import { useCallback, useEffect, useRef, useState } from "react";
import { store } from "./store";

const LEADERBOARD = "com.prettythingsonline.koicanal.highscore";

interface Change { player?: string | null; asking: boolean }
declare class GameCenter extends NativeModule<{ onChange: (change: Change) => void }> {
  start(): Promise<void>;
  submit(score: number, leaderboard: string): Promise<void>;
  show(): Promise<void>;
}
const native = requireOptionalNativeModule<GameCenter>("GameCenter");

/** Sends a score, and keeps the best one that didn't arrive for the next time. */
async function send(player: string, score: number) {
  const key = `unsent.${player}`;
  const best = Math.max(score, Number(await store.get(key)) || 0);
  if (!native || !best) return;
  store.set(key, String(best));
  try {
    await native.submit(best, LEADERBOARD);
    store.set(key, "0");
  } catch { /* Offline. It goes along with the next score or sign-in. */ }
}

/** The game never waits for Game Center, and plays the same without it. */
export function useGameCenter(onAsk: () => void) {
  const player = useRef<string | null>(null);
  const [signedIn, setSignedIn] = useState(false);

  useEffect(() => {
    if (!native) return;
    const changes = native.addListener("onChange", (change) => {
      player.current = change.player ?? null;
      setSignedIn(player.current !== null);
      if (change.asking) onAsk();
      if (player.current) void send(player.current, 0);
    });
    native.start().catch(() => {});
    return () => changes.remove();
  }, [onAsk]);

  const submit = useCallback((score: number) => {
    if (player.current) void send(player.current, score);
  }, []);
  const show = useCallback(() => void native?.show().catch(() => {}), []);
  return { signedIn, submit, show };
}
