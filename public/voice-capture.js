// The audio context supplies 16 kHz mono. Send only complete 32 ms blocks.
class VoiceCapture extends AudioWorkletProcessor {
  block = new Float32Array(512)
  offset = 0
  process(inputs) {
    const channel = inputs[0]?.[0]
    if (channel) for (const sample of channel) {
      this.block[this.offset++] = sample
      if (this.offset === this.block.length) {
        this.port.postMessage(this.block)
        this.offset = 0
      }
    }
    return true
  }
}
registerProcessor('nova-voice', VoiceCapture)
