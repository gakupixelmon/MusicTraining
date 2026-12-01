class PitchCaptureProcessor extends AudioWorkletProcessor {
  process(inputs, outputs) {
    const channel = inputs[0]?.[0]
    const output = outputs[0]?.[0]
    if (output) output.fill(0)
    if (channel) { const copy = channel.slice(); this.port.postMessage(copy.buffer, [copy.buffer]) }
    return true
  }
}
registerProcessor('pitch-capture-processor', PitchCaptureProcessor)
