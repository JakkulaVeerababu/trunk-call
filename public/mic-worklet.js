/** Turns microphone audio at any rate into 16 kHz 16-bit chunks of 100 ms. */
class Mic extends AudioWorkletProcessor {
  constructor() {
    super();
    this.step = sampleRate / 16000;
    this.position = 0;
    this.previous = 0;
    this.out = new Int16Array(1600);
    this.filled = 0;
  }
  process([input]) {
    const samples = input[0];
    if (!samples) return true;
    let position = this.position;
    while (position < samples.length) {
      const index = Math.floor(position);
      const before = index === 0 ? this.previous : samples[index - 1];
      const value = before + (samples[index] - before) * (position - index);
      this.out[this.filled++] = Math.max(-1, Math.min(1, value)) * 32767;
      if (this.filled === this.out.length) {
        this.port.postMessage(this.out.buffer, [this.out.buffer]);
        this.out = new Int16Array(1600);
        this.filled = 0;
      }
      position += this.step;
    }
    this.position = position - samples.length;
    this.previous = samples[samples.length - 1];
    return true;
  }
}
registerProcessor("mic", Mic);
