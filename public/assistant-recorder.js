// AudioContext 已将采样率统一为 16 kHz。只传给当前页面，不回放麦克风。
class VoiceCapture extends AudioWorkletProcessor {
  process(inputs) {
    const channel = inputs[0]?.[0];
    if (channel?.length) {
      const pcm = new Int16Array(channel.length);
      for (let i = 0; i < channel.length; i++) {
        pcm[i] = Math.round(Math.max(-1, Math.min(1, channel[i])) * 32767);
      }
      this.port.postMessage(pcm.buffer, [pcm.buffer]);
    }
    return true;
  }
}

registerProcessor("li-crm-voice", VoiceCapture);
