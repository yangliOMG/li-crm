"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { MAX_BYTES, MAX_SECONDS, SAMPLE_RATE } from "@/lib/assistant/audio";

type Phase = "idle" | "starting" | "listening" | "transcribing";
interface Recording {
  controller: AbortController;
  stop?: () => void;
}

function microphoneError(reason: unknown) {
  const name = reason instanceof Error ? reason.name : "";
  if (name === "NotAllowedError") return "未获得麦克风权限。请在浏览器中允许使用麦克风，或直接打字。";
  if (name === "NotFoundError") return "没有找到麦克风，请连接设备后重试。";
  if (name === "NotReadableError") return "麦克风可能正被其他应用占用，请稍后重试。";
  return "无法启动麦克风，请检查浏览器和设备设置，或直接打字。";
}

async function capture(session: Recording, ready: () => void, tick: (seconds: number) => void) {
  const signal = session.controller.signal;
  const context = new AudioContext({ sampleRate: SAMPLE_RATE });
  let microphone: MediaStream | undefined;
  let node: AudioWorkletNode | undefined;
  let timer: number | undefined;
  const chunks: ArrayBuffer[] = [];
  const release = () => {
    window.clearInterval(timer);
    microphone?.getTracks().forEach((track) => track.stop());
    node?.disconnect();
    node?.port.close();
    if (context.state !== "closed") void context.close().catch(() => {});
  };
  signal.addEventListener("abort", release, { once: true });
  try {
    // 在点击的用户手势内唤醒 Web Audio。授权框尚未关闭时也可能取消或被拒绝。
    const started = context.resume().then(() => true, () => false);
    microphone = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true }, video: false,
    });
    signal.throwIfAborted();
    if (!await started) throw new Error("音频设备未就绪");
    signal.throwIfAborted();
    await context.audioWorklet.addModule("/assistant-recorder.js");
    signal.throwIfAborted();
    node = new AudioWorkletNode(context, "li-crm-voice");
    const source = context.createMediaStreamSource(microphone);
    source.connect(node).connect(context.destination);
    let size = 0;
    await new Promise<void>((resolve, reject) => {
      const failed = () => reject(new Error("录音中断"));
      signal.addEventListener("abort", failed, { once: true });
      microphone!.getAudioTracks()[0].onended = failed;
      node!.onprocessorerror = failed;
      session.stop = resolve;
      node!.port.onmessage = (event: MessageEvent<ArrayBuffer>) => {
        const part = event.data.slice(0, MAX_BYTES - size);
        chunks.push(part);
        size += part.byteLength;
        if (size >= MAX_BYTES) resolve();
      };
      const start = performance.now();
      timer = window.setInterval(() => {
        const seconds = Math.floor((performance.now() - start) / 1000);
        tick(Math.min(seconds, MAX_SECONDS - 1));
        if (seconds >= MAX_SECONDS) resolve();
      }, 200);
      ready();
    });
    return new Blob(chunks, { type: "application/octet-stream" });
  } finally {
    session.stop = undefined;
    signal.removeEventListener("abort", release);
    release();
  }
}

export function useVoiceInput(onText: (transcript: string) => void, onError: (error: string) => void) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [seconds, setSeconds] = useState(0);
  const active = useRef<Recording | null>(null);

  const cancel = useCallback(() => {
    active.current?.controller.abort();
    active.current = null;
    setPhase("idle");
  }, []);

  useEffect(() => {
    const hide = () => { if (document.hidden) cancel(); };
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("pagehide", cancel);
    return () => {
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("pagehide", cancel);
      active.current?.controller.abort();
      active.current = null;
    };
  }, [cancel]);

  async function start() {
    if (active.current) return;
    onError("");
    if (!window.isSecureContext) return onError("请通过 HTTPS 或 localhost 打开页面后再使用麦克风。");
    if (!navigator.mediaDevices?.getUserMedia || !window.AudioContext || !window.AudioWorkletNode) {
      return onError("当前浏览器不支持麦克风录音，请用新版浏览器或系统键盘的语音输入。");
    }
    const session: Recording = { controller: new AbortController() };
    active.current = session;
    setPhase("starting");
    setSeconds(0);
    const { signal } = session.controller;
    let uploading = false;
    let deadline: number | undefined;
    try {
      const audio = await capture(session, () => setPhase("listening"), setSeconds);
      if (signal.aborted) return;
      uploading = true;
      setPhase("transcribing");
      deadline = window.setTimeout(() => {
        if (active.current === session) {
          cancel();
          onError("语音转写超时，请重试或直接打字。");
        }
      }, 35000);
      const response = await fetch("/api/assistant/speech", { method: "POST", signal, body: audio });
      const data = await response.json();
      if (signal.aborted) return;
      if (!response.ok || !data.text) return onError(data.error || "语音转写失败，请重试。");
      onText(data.text);
    } catch (reason) {
      if (!signal.aborted) onError(uploading ? "语音转写失败，请检查网络后重试。" : microphoneError(reason));
    } finally {
      window.clearTimeout(deadline);
      if (active.current === session) {
        active.current = null;
        setPhase("idle");
      }
    }
  }

  return { phase, seconds, start, cancel, stop: () => active.current?.stop?.() };
}
