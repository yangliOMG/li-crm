// 浏览器和服务端之间只传单声道 16 kHz、16 位小端 PCM，最长一分钟。
export const SAMPLE_RATE = 16_000;
export const MAX_SECONDS = 60;
export const MAX_BYTES = SAMPLE_RATE * MAX_SECONDS * 2;

export function hasVoice(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let energy = 0;
  let voiced = 0;
  const frame = SAMPLE_RATE / 20;
  for (let i = 0; i < bytes.byteLength / 2; i++) {
    const sample = view.getInt16(i * 2, true) / 32768;
    energy += sample * sample;
    if ((i + 1) % frame === 0) {
      if (energy / frame > 0.004 ** 2) voiced++;
      energy = 0;
    }
  }
  // 至少 3 个 50 ms 帧达到人声阈值，避免静音被解码成无关文字。
  return voiced >= 3;
}
