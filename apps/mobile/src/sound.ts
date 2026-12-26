import type { GameEvent } from "@koi/engine";
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from "expo-audio";
import * as Haptics from "expo-haptics";

/* The files are made by scripts/make-sounds.mjs. */
const FILES = {
  grain0: require("../assets/sounds/grain0.wav"),
  grain1: require("../assets/sounds/grain1.wav"),
  grain2: require("../assets/sounds/grain2.wav"),
  grain3: require("../assets/sounds/grain3.wav"),
  lotus: require("../assets/sounds/lotus.wav"),
  bump: require("../assets/sounds/bump.wav"),
  treat: require("../assets/sounds/treat.wav"),
  extraLife: require("../assets/sounds/extraLife.wav"),
  caught: require("../assets/sounds/caught.wav"),
  cleared: require("../assets/sounds/cleared.wav"),
  start: require("../assets/sounds/start.wav"),
  over: require("../assets/sounds/over.wav"),
} as const;

export class Sound {
  muted = false;
  private readonly players = new Map<keyof typeof FILES, AudioPlayer>();
  private grain = 0;

  /** Loads everything, so that the first notes aren't late. Safe to call again. */
  load(): void {
    if (this.players.size) return;
    // The ring switch silences the game, and the player's own music keeps going.
    setAudioModeAsync({ playsInSilentMode: false, interruptionMode: "mixWithOthers" }).catch(() => {});
    for (const [name, file] of Object.entries(FILES)) {
      this.players.set(name as keyof typeof FILES, createAudioPlayer(file, { keepAudioSessionActive: true }));
    }
  }

  unload(): void {
    for (const player of this.players.values()) player.remove();
    this.players.clear();
  }

  play({ type }: GameEvent): void {
    if (type === "bump") void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    if (type === "caught") void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
    if (this.muted) return;
    const name = type === "grain" ? (`grain${this.grain++ % 4}` as "grain0") : type;
    const player = this.players.get(name);
    if (!player) return;
    player.seekTo(0).catch(() => {});
    player.play();
  }
}
