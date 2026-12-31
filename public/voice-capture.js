// AudioWorklet sends batches of mono samples and does not play mic input back.
class VoiceCapture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.batch = new Float32Array(1024);
    this.used = 0;
  }

  process(inputs) {
    const channel = inputs[0]?.[0];
    if (!channel) return true;
    for (let offset = 0; offset < channel.length;) {
      const size = Math.min(channel.length - offset, 1024 - this.used);
      this.batch.set(channel.subarray(offset, offset + size), this.used);
      this.used += size;
      offset += size;
      if (this.used === this.batch.length) {
        this.port.postMessage(this.batch, [this.batch.buffer]);
        this.batch = new Float32Array(1024);
        this.used = 0;
      }
    }
    return true;
  }
}

registerProcessor('cpmv-voice-capture', VoiceCapture);
