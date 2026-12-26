import type { GameEvent } from "@koi/engine";

/** Small plucked notes made on the spot, so there are no audio files to load. */
export class Sound {
  muted = false;
  private context: AudioContext | null = null;
  private grain = 0;

  /** Browsers only allow sound after a tap or key press, so call this from one. */
  unlock(): void {
    this.context ??= new AudioContext();
    void this.context.resume();
  }

  play(event: GameEvent): void {
    switch (event.type) {
      case "grain":
        return this.pluck([392, 440, 523, 587][this.grain++ % 4]!, 0, 0.07, 0.05);
      case "lotus":
        return this.run([294, 392, 440, 587, 784], 0.06, 0.12);
      case "bump":
        this.pluck(130, 0, 0.18, 0.2);
        return this.run([587, 784, 1175], 0.05, 0.1);
      case "treat":
        return this.run([784, 880, 1175], 0.07, 0.12);
      case "extraLife":
        return this.run([523, 587, 784, 1047], 0.1, 0.14);
      case "caught":
        return this.run([440, 392, 330, 294, 220], 0.12, 0.14);
      case "cleared":
        return this.run([392, 440, 523, 587, 784, 1047], 0.11, 0.14);
      case "start":
        return this.run([294, 440, 587], 0.08, 0.12);
      case "over":
        return this.run([294, 220, 147], 0.22, 0.14);
    }
  }

  private run(notes: number[], gap: number, volume: number): void {
    notes.forEach((note, i) => this.pluck(note, i * gap, 0.35, volume));
  }

  private pluck(frequency: number, delay: number, length: number, volume: number): void {
    const c = this.context;
    if (!c || this.muted) return;
    const at = c.currentTime + delay;
    const tone = c.createOscillator();
    const gain = c.createGain();
    tone.type = "triangle";
    tone.frequency.setValueAtTime(frequency * 1.02, at);
    tone.frequency.exponentialRampToValueAtTime(frequency, at + 0.03);
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(volume, at + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0005, at + length);
    tone.connect(gain).connect(c.destination);
    tone.start(at);
    tone.stop(at + length);
  }
}
