/** A minimal recording stand-in for the Web Audio API, enough for the audio modules to run in Node. */

export type ParamEventKind = 'set' | 'linear' | 'exp' | 'target' | 'cancel';

export interface ParamEvent {
  kind: ParamEventKind;
  value: number;
  time: number;
  timeConstant?: number;
}

export class FakeParam {
  events: ParamEvent[] = [];
  constructor(public value: number) {}
  setValueAtTime(value: number, time: number): this {
    this.events.push({ kind: 'set', value, time });
    this.value = value;
    return this;
  }
  linearRampToValueAtTime(value: number, time: number): this {
    this.events.push({ kind: 'linear', value, time });
    this.value = value;
    return this;
  }
  exponentialRampToValueAtTime(value: number, time: number): this {
    this.events.push({ kind: 'exp', value, time });
    this.value = value;
    return this;
  }
  setTargetAtTime(value: number, time: number, timeConstant: number): this {
    this.events.push({ kind: 'target', value, time, timeConstant });
    return this;
  }
  cancelScheduledValues(time: number): this {
    this.events.push({ kind: 'cancel', value: this.value, time });
    return this;
  }
  /** The last event of a kind, for assertions. */
  last(kind: ParamEventKind): ParamEvent | undefined {
    return this.events.filter((e) => e.kind === kind).at(-1);
  }
}

export class FakeNode {
  connections: object[] = [];
  disconnected = false;
  connect<T extends object>(dest: T): T {
    this.connections.push(dest);
    return dest;
  }
  disconnect(): void {
    this.disconnected = true;
  }
}

export class FakeBuffer {
  readonly duration: number;
  private readonly channels: Float32Array[];
  constructor(
    readonly numberOfChannels: number,
    readonly length: number,
    readonly sampleRate: number,
  ) {
    this.duration = length / sampleRate;
    this.channels = Array.from({ length: numberOfChannels }, () => new Float32Array(length));
  }
  getChannelData(i: number): Float32Array {
    const c = this.channels[i];
    if (!c) throw new Error(`no channel ${i}`);
    return c;
  }
}

class FakeScheduled extends FakeNode {
  startedAt: number | null = null;
  startOffset = 0;
  stoppedAt: number | null = null;
  onended: (() => void) | null = null;
  start(when = 0, offset = 0): void {
    this.startedAt = when;
    this.startOffset = offset;
  }
  stop(when = 0): void {
    this.stoppedAt = when;
  }
  /** Simulate the end of playback. */
  end(): void {
    this.onended?.();
  }
}

export class FakeBufferSource extends FakeScheduled {
  buffer: FakeBuffer | null = null;
  loop = false;
  playbackRate = new FakeParam(1);
}

export class FakeOscillator extends FakeScheduled {
  type = 'sine';
  frequency = new FakeParam(440);
  detune = new FakeParam(0);
}

export class FakeGain extends FakeNode {
  gain = new FakeParam(1);
}

export class FakePanner extends FakeNode {
  pan = new FakeParam(0);
}

export class FakeFilter extends FakeNode {
  type = 'lowpass';
  frequency = new FakeParam(350);
  Q = new FakeParam(1);
  gain = new FakeParam(0);
}

export class FakeDelay extends FakeNode {
  delayTime = new FakeParam(0);
}

export class FakeCompressor extends FakeNode {
  threshold = new FakeParam(-24);
  knee = new FakeParam(30);
  ratio = new FakeParam(12);
  attack = new FakeParam(0.003);
  release = new FakeParam(0.25);
}

export class FakeAudioContext {
  currentTime = 0;
  readonly sampleRate = 48000;
  state: 'suspended' | 'running' | 'closed' = 'suspended';
  readonly destination = new FakeNode();
  /** When true, decodeAudioData rejects (an undecodable file). */
  failDecode = false;
  /** Length in seconds of buffers returned by decodeAudioData. */
  decodedSeconds = 1;
  readonly sources: FakeBufferSource[] = [];
  readonly gains: FakeGain[] = [];
  readonly panners: FakePanner[] = [];
  readonly filters: FakeFilter[] = [];
  readonly oscillators: FakeOscillator[] = [];
  readonly compressors: FakeCompressor[] = [];

  createBuffer(channels: number, length: number, sampleRate: number): FakeBuffer {
    return new FakeBuffer(channels, length, sampleRate);
  }
  createBufferSource(): FakeBufferSource {
    return this.track(this.sources, new FakeBufferSource());
  }
  createGain(): FakeGain {
    return this.track(this.gains, new FakeGain());
  }
  createStereoPanner(): FakePanner {
    return this.track(this.panners, new FakePanner());
  }
  createBiquadFilter(): FakeFilter {
    return this.track(this.filters, new FakeFilter());
  }
  createOscillator(): FakeOscillator {
    return this.track(this.oscillators, new FakeOscillator());
  }
  createDelay(_max?: number): FakeDelay {
    return new FakeDelay();
  }
  createDynamicsCompressor(): FakeCompressor {
    return this.track(this.compressors, new FakeCompressor());
  }
  decodeAudioData(_data: ArrayBuffer): Promise<FakeBuffer> {
    if (this.failDecode) return Promise.reject(new Error('undecodable'));
    return Promise.resolve(
      new FakeBuffer(1, Math.round(this.decodedSeconds * this.sampleRate), this.sampleRate),
    );
  }
  resume(): Promise<void> {
    this.state = 'running';
    return Promise.resolve();
  }
  close(): Promise<void> {
    this.state = 'closed';
    return Promise.resolve();
  }

  /** Sources that play a real (non-silent, longer than one sample) buffer. */
  playedSources(): FakeBufferSource[] {
    return this.sources.filter((s) => s.buffer !== null && s.buffer.length > 1 && s.startedAt !== null);
  }

  private track<T>(list: T[], node: T): T {
    list.push(node);
    return node;
  }
}

/** The fake typed as the real thing for the code under test. */
export function asContext(f: FakeAudioContext): AudioContext {
  return f as unknown as AudioContext;
}

export function asGain(g: FakeGain): GainNode {
  return g as unknown as GainNode;
}

export function asNode(n: FakeNode): AudioNode {
  return n as unknown as AudioNode;
}
