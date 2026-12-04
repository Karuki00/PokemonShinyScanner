let audioContext: AudioContext | null = null;

function getAudioContext() {
  audioContext ??= new AudioContext();
  if (audioContext.state === "suspended") void audioContext.resume();
  return audioContext;
}

function playTone(frequency: number, startAt: number, duration: number, volume: number, type: OscillatorType = "sine") {
  const context = getAudioContext();
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(frequency, startAt);
  gain.gain.setValueAtTime(0.0001, startAt);
  gain.gain.exponentialRampToValueAtTime(volume, startAt + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);
  oscillator.connect(gain).connect(context.destination);
  oscillator.start(startAt);
  oscillator.stop(startAt + duration + 0.02);
}

export function playFiveSecondCountdown() {
  const context = getAudioContext();
  const startAt = context.currentTime + 0.03;
  [5, 4, 3, 2, 1].forEach((value, index) => {
    playTone(value === 1 ? 880 : 660, startAt + index, 0.16, 0.055, "square");
  });
  // A longer, brighter double cue marks the exact zero/input moment.
  playTone(1320, startAt + 5, 0.32, 0.1, "sine");
  playTone(1760, startAt + 5.08, 0.42, 0.085, "sine");
}

export function playShinyFoundSound() {
  const context = getAudioContext();
  const startAt = context.currentTime + 0.03;
  [784, 988, 1175, 1568].forEach((frequency, index) => {
    playTone(frequency, startAt + index * 0.12, 0.28, 0.065, "triangle");
  });
  playTone(2093, startAt + 0.5, 0.5, 0.08, "sine");
}
