// The fire and the wind outside, made from noise as they play, so there is
// nothing to download and no recording to credit.

const SECONDS = 4; // of noise, looped

/** Noise with no audible seam: the end is faded into the beginning. */
function noise(context: BaseAudioContext, brown: boolean): AudioBuffer {
  const length = context.sampleRate * SECONDS;
  const fade = context.sampleRate / 4;
  const raw = new Float32Array(length + fade);
  let last = 0;
  for (let i = 0; i < raw.length; i++) {
    const white = Math.random() * 2 - 1;
    // Brown noise, mostly low rumble, is white noise that wanders.
    last = (last + 0.02 * white) / 1.02;
    raw[i] = brown ? last * 3.5 : white;
  }
  for (let i = 0; i < fade; i++) {
    const t = i / fade;
    raw[i] = raw[i] * Math.sqrt(t) + raw[length + i] * Math.sqrt(1 - t);
  }
  const buffer = context.createBuffer(1, length, context.sampleRate);
  buffer.copyToChannel(raw.subarray(0, length), 0);
  return buffer;
}

/** Builds the fire and wind into `output`. Takes any context, so it can also be rendered offline. */
export function createSoundscape(context: BaseAudioContext, output: AudioNode) {
  const white = noise(context, false);
  const brown = noise(context, true);

  const gain = (value: number, to: AudioNode | AudioParam) => {
    const node = context.createGain();
    node.gain.value = value;
    node.connect(to as AudioNode);
    return node;
  };
  const filter = (type: BiquadFilterType, frequency: number, q: number, to: AudioNode) => {
    const node = context.createBiquadFilter();
    node.type = type;
    node.frequency.value = frequency;
    node.Q.value = q;
    node.connect(to);
    return node;
  };
  const loop = (buffer: AudioBuffer, to: AudioNode) => {
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.connect(to);
    source.start(0, Math.random() * SECONDS);
  };
  /** A slow wave that pushes a setting up and down by `depth`. */
  const sway = (rate: number, depth: number, param: AudioParam) => {
    const wave = context.createOscillator();
    wave.frequency.value = rate;
    wave.connect(gain(depth, param));
    wave.start();
  };

  const fire = gain(1, output);
  const wind = gain(0.1, output);

  // The fire's low roar, fluttering a little.
  const roar = gain(0.05, fire);
  loop(brown, filter("lowpass", 420, 0.5, roar));
  sway(1.7, 0.01, roar.gain);
  sway(3.1, 0.007, roar.gain);

  // Wind, rising and falling in pitch and strength. The two waves of each drift
  // in and out of step, so a gust does not come round on a beat.
  const gust = gain(0.3, wind);
  const howl = filter("bandpass", 380, 1.4, gust);
  loop(white, howl);
  sway(0.067, 110, howl.frequency);
  sway(0.151, 60, howl.frequency);
  sway(0.089, 0.13, gust.gain);
  sway(0.037, 0.08, gust.gain);

  /** One snap from the logs: a very short, filtered burst of noise. */
  function crackle(at: number) {
    // Mostly small ticks, now and then a loud pop.
    const loud = 0.05 + Math.random() ** 4 * 0.6;
    const long = 0.004 + Math.random() ** 2 * 0.035;
    const level = context.createGain();
    level.gain.setValueAtTime(loud, at);
    level.gain.exponentialRampToValueAtTime(0.001, at + long);
    level.connect(fire);
    const source = context.createBufferSource();
    source.buffer = white;
    source.connect(filter("bandpass", 900 + Math.random() * 4000, 1.5, level));
    source.start(at, Math.random() * (SECONDS - 0.1), long);
    source.onended = () => level.disconnect();
  }

  let next = 0;
  return {
    /** Lays down the crackles up to `until`, in the context's time. */
    schedule(until: number) {
      next = Math.max(next, context.currentTime);
      while (next < until) {
        crackle(next);
        // Irregular gaps, some long, as a fire has.
        next += -Math.log(1 - Math.random()) * 0.14;
      }
    },
    /** At the window the wind is louder and the fire further off. The wind stays low: it is outside. */
    atWindow(there: boolean) {
      wind.gain.setTargetAtTime(there ? 0.25 : 0.1, context.currentTime, 0.5);
      fire.gain.setTargetAtTime(there ? 0.45 : 1, context.currentTime, 0.5);
    },
  };
}

/** The sound switch. Silent until the visitor turns it on. */
export function createSound() {
  let context: AudioContext | undefined;
  let volume: GainNode;
  let scape: ReturnType<typeof createSoundscape>;
  let timer = 0;
  let stopping = 0;
  let on = false;
  let inRoom = true;
  let atWindow = false;

  const schedule = () => scape.schedule(context!.currentTime + 0.6);

  /** Fades in or out to match whether there should be sound. */
  function apply() {
    const play = on && inRoom && !document.hidden;
    if (!context) {
      if (!play) return;
      context = new AudioContext();
      volume = context.createGain();
      volume.gain.value = 0;
      volume.connect(context.destination);
      scape = createSoundscape(context, volume);
      scape.atWindow(atWindow);
    }
    clearTimeout(stopping);
    clearInterval(timer);
    volume.gain.setTargetAtTime(play ? 0.7 : 0, context.currentTime, 0.15);
    if (play) {
      context.resume();
      schedule();
      timer = window.setInterval(schedule, 200);
    } else {
      // Lets the fade finish, then stops the audio work altogether.
      stopping = window.setTimeout(() => context!.suspend(), 600);
    }
  }
  document.addEventListener("visibilitychange", apply);

  return {
    get on() {
      return on;
    },
    /** Must first be called from a click or key press, or browsers stay silent. */
    toggle() {
      on = !on;
      apply();
    },
    setInRoom(value: boolean) {
      inRoom = value;
      apply();
    },
    setAtWindow(value: boolean) {
      atWindow = value;
      if (context) scape.atWindow(value);
    },
  };
}
