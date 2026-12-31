'use strict';

const SAMPLE_RATE = 16000;
const MAX_SAMPLES = SAMPLE_RATE * 12;

function encodeWav(samples) {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  for (const [offset, label] of [[0, 'RIFF'], [8, 'WAVE'], [12, 'fmt '], [36, 'data']]) {
    for (let i = 0; i < label.length; i++) view.setUint8(offset + i, label.charCodeAt(i));
  }
  view.setUint32(4, buffer.byteLength - 8, true);
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, SAMPLE_RATE, true);
  view.setUint32(28, SAMPLE_RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  view.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const sample = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(44 + i * 2, sample * (sample < 0 ? 32768 : 32767), true);
  }
  return buffer;
}

async function openCapture(signal, onLevel, onLimit) {
  const context = new AudioContext({ sampleRate: SAMPLE_RATE });
  const samples = new Float32Array(MAX_SAMPLES);
  let length = 0;
  let stream;
  let source;
  let capture;
  let closed = false;

  function close() {
    if (closed) return;
    closed = true;
    signal.removeEventListener('abort', close);
    stream?.getTracks().forEach(track => track.stop());
    source?.disconnect();
    if (capture) {
      capture.port.onmessage = null;
      capture.port.close();
      capture.disconnect();
    }
    context.close().catch(() => {});
  }

  signal.addEventListener('abort', close, { once: true });
  try {
    // Permission may take time and callers may leave the page while it is open.
    const input = navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, autoGainControl: true, echoCancellation: true, noiseSuppression: true }
    }).then(media => {
      stream = media;
      if (closed) stream.getTracks().forEach(track => track.stop());
    });
    await Promise.all([input, context.resume(), context.audioWorklet.addModule('/voice-capture.js')]);
    signal.throwIfAborted();
    if (context.sampleRate !== SAMPLE_RATE) throw Error('Unexpected sample rate');
    source = context.createMediaStreamSource(stream);
    capture = new AudioWorkletNode(context, 'cpmv-voice-capture', { channelCount: 1 });
    capture.port.onmessage = ({ data }) => {
      const chunk = data.subarray(0, samples.length - length);
      samples.set(chunk, length);
      length += chunk.length;
      let energy = 0;
      for (const sample of chunk) energy += sample * sample;
      onLevel(Math.min(1, Math.sqrt(energy / Math.max(1, chunk.length)) * 18), length / SAMPLE_RATE);
      if (length >= MAX_SAMPLES) onLimit();
    };
    source.connect(capture).connect(context.destination);
    return {
      close,
      finish() {
        close();
        return length >= SAMPLE_RATE / 4 ? encodeWav(samples.subarray(0, length)) : null;
      }
    };
  } catch (error) {
    close();
    throw error;
  }
}

module.exports = { openCapture, encodeWav };
