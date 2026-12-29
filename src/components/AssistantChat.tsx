"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import {
  ArrowUp, ArrowUpRight, Check, ChevronRight, KeyRound, LoaderCircle, MessageSquarePlus,
  Mic, ReceiptText, ShieldCheck, Square, Store, X,
} from "lucide-react";
import { ASSISTANT_NAME } from "@/lib/app-config";
import { formatMoney } from "@/lib/order";
import { getIntent } from "@/lib/intent";
import { toDatetimeLocal } from "@/lib/visit-time";
import type { AssistantResult, VisitSeed } from "@/lib/assistant/draft";
import { MAX_MESSAGE_LENGTH } from "@/lib/assistant/message";
import AssistantPortrait, { activities, ReplyAvatar, type Activity } from "./AssistantPortrait";
import { useVoiceInput } from "./useVoiceInput";
import styles from "./AssistantChat.module.css";
import visitStyles from "./Visit.module.css";

const VisitForm = dynamic(() => import("./VisitForm"), {
  loading: () => <p role="status" className="state meta">正在打开核对表单…</p>,
});

const examples = [
  { title: "新增陌拜记录", icon: Store, href: "/visits/new", detail: "填写门店、联系人与拜访情况。", text: "拜访了星河咖啡，联系人陈店长，很有意向。" },
  { title: "新增订单", icon: ReceiptText, href: "/visits/new?order=1", detail: "填写订单金额、产品数量与生产排期。", text: "给青柠书店开一单，2 件合计 3200 元，预付 800 元。" },
];

type Exchange = { message: string; result: AssistantResult };
type Review = { draft: VisitSeed; time: string };
type Pending = { message: string; phase: "thinking" | "working" };

function Reply({ result, review, disabled }: {
  result: AssistantResult;
  review: (draft: VisitSeed) => void;
  disabled: boolean;
}) {
  if (result.intent === "unsupported") {
    return <p className={styles.refusal}>这项任务暂不支持。我目前只支持新增陌拜记录和新增订单，请单独描述要录入的内容。</p>;
  }
  const { draft } = result;
  const { order } = draft;
  const dates = order?.dates.map((day, i) => day && `第 ${i + 1} 件 ${day}`).filter(Boolean);
  const items = [
    ["店名", draft.shopName],
    ["联系人", [draft.contactName, draft.contactPhone].filter(Boolean).join(" · ")],
    ["地址", draft.address],
    ["拜访意愿", !order && draft.intentLevel ? getIntent(draft.intentLevel).label : ""],
    ["总金额", order?.totalAmount && formatMoney(order.totalAmount)],
    ["预付金额", order?.prepaidAmount && formatMoney(order.prepaidAmount)],
    ["产品数量", order?.quantity && order.quantity + " 件"],
    ["排期", dates?.join("、")],
  ].filter(([, value]) => value);
  return (
    <div className={styles.reply}>
      <p>我整理了<strong>{order ? "订单草稿" : "陌拜草稿"}</strong>，请核对后再保存。
        {order && "保存订单时会一并创建「明确接受」的拜访记录。"}</p>
      <section className={"panel " + styles.draft}>
        <h3>{order ? <ReceiptText size={17} /> : <Store size={17} />}{order ? "订单草稿" : "陌拜草稿"}
          <span>未保存</span>
        </h3>
        {items.length ? <dl>{items.map(([label, value]) => (
          <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
        ))}</dl> : <p className="meta">请在表单中填写{order ? "店名、金额和排期" : "店名和拜访情况"}。</p>}
        <button type="button" className="btn primary" disabled={disabled} onClick={() => review(draft)}>
          {order ? "核对订单" : "核对陌拜记录"}<ChevronRight size={16} />
        </button>
      </section>
    </div>
  );
}

type AssistantConfig = { notice: string; model: string; speechNotice: string; speechLabel: string };

export default function AssistantChat({ notice, model, speechNotice, speechLabel }: AssistantConfig) {
  const configured = !notice;
  const canRecord = configured && !speechNotice;
  const [text, setText] = useState("");
  const [exchanges, setExchanges] = useState<Exchange[]>([]);
  const [pending, setPending] = useState<Pending | null>(null);
  const [error, setError] = useState("");
  const [review, setReview] = useState<Review | null>(null);
  const main = useRef<HTMLElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const request = useRef<AbortController | null>(null);
  const chatting = !!(exchanges.length || pending);

  const voice = useVoiceInput((transcript) => {
    const next = text.trim() ? text.trimEnd() + "，" + transcript : transcript;
    if (next.length > MAX_MESSAGE_LENGTH) {
      setError("加入这段语音后消息会超过 2000 字，请先精简原文。");
      return;
    }
    setText(next);
  }, setError);
  const speaking = voice.phase !== "idle";
  const listening = voice.phase === "listening";
  const activity: Activity = voice.phase !== "idle" ? voice.phase
    : pending ? pending.phase : error ? "error"
    : text.trim() || !exchanges.length ? "idle"
    : exchanges.at(-1)?.result.intent === "unsupported" ? "unsupported" : "ready";

  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    // 手机键盘通常只压缩视觉视口，100dvh 本身不会跟着变小。
    const viewport = window.visualViewport;
    const element = main.current;
    const shell = element?.parentElement;
    if (!viewport || !element || !shell) return;
    const resize = () => {
      const compact = viewport.scale === 1 && viewport.height < window.innerHeight - 80;
      if (compact) shell.style.setProperty("--chat-height", viewport.height + "px");
      else shell.style.removeProperty("--chat-height");
      element.toggleAttribute("data-compact", compact);
    };
    resize();
    viewport.addEventListener("resize", resize);
    return () => {
      viewport.removeEventListener("resize", resize);
      shell.style.removeProperty("--chat-height");
    };
  }, [review]);
  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [exchanges, pending?.message, review]);
  useEffect(() => {
    if (box.current) {
      box.current.style.height = "auto";
      box.current.style.height = box.current.scrollHeight + "px";
    }
  }, [text, review]);

  function reset() {
    request.current?.abort();
    request.current = null;
    voice.cancel();
    setExchanges([]);
    setPending(null);
    setText("");
    setError("");
  }

  async function send() {
    const message = text.trim();
    if (!configured || !message || request.current || speaking) return;
    const controller = new AbortController();
    request.current = controller;
    if (window.matchMedia("(pointer: coarse)").matches) box.current?.blur();
    setPending({ message, phase: "thinking" });
    setText("");
    setError("");
    // 只在持续等待时换动作，不延迟回复，也不额外调用模型。
    const working = window.setTimeout(() => {
      if (request.current === controller) setPending({ message, phase: "working" });
    }, 1500);
    const timer = window.setTimeout(() => controller.abort(), 45000);
    try {
      const response = await fetch("/api/assistant", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message }), signal: controller.signal,
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      if (request.current !== controller) return;
      setExchanges((rows) => [...rows, { message, result: data }]);
    } catch (reason) {
      if (request.current !== controller) return;
      setText(message);
      setError(reason instanceof Error && !(reason instanceof TypeError || reason instanceof SyntaxError) && !controller.signal.aborted
        ? reason.message : "没有收到回复，消息已保留，请重试。");
    } finally {
      window.clearTimeout(timer);
      window.clearTimeout(working);
      if (request.current === controller) {
        setPending(null);
        request.current = null;
      }
    }
  }

  if (review) {
    return (
      <main id="main" className={visitStyles.main}>
        <VisitForm back="/assistant" time={review.time} newOrder={!!review.draft.order} seed={review.draft}
          onBack={() => setReview(null)} />
      </main>
    );
  }

  return (
    <main ref={main} className={styles.main} id="main" data-chat={chatting} data-configured={configured}>
      {chatting ? (
        <>
          <div className={styles.heading}>
            {pending ? <ReplyAvatar className={styles.profile} />
              : <AssistantPortrait className={styles.portrait} activity={activity} />}
            <div>
              <h1>{ASSISTANT_NAME}</h1>
              <p role="status">{pending ? "AI 助手" : activities[activity]}</p>
            </div>
            <button type="button" className="btn small" onClick={reset}>
              <MessageSquarePlus size={16} />新对话
            </button>
          </div>
          <div className={styles.log} ref={log} role="log" aria-label="对话记录" aria-live="polite">
            {exchanges.map(({ message, result }, i) => (
              <div className={styles.exchange} key={i}>
                <p className={styles.user}>{message}</p>
                <div className={styles.answer}>
                  <ReplyAvatar className={styles.avatar} />
                  <Reply result={result} disabled={speaking || !!pending} review={(draft) => {
                    setReview({ draft, time: toDatetimeLocal() });
                    window.scrollTo(0, 0);
                  }} />
                </div>
              </div>
            ))}
            {pending && (
              <div className={styles.exchange}>
                <p className={styles.user}>{pending.message}</p>
                <div className={styles.thinking}>
                  <AssistantPortrait className={styles.portrait} activity={pending.phase} />
                  <p aria-hidden="true">{activities[pending.phase]}<i /><i /><i /></p>
                </div>
              </div>
            )}
          </div>
        </>
      ) : (
        <div className={styles.welcome}>
          <AssistantPortrait className={styles.portrait} activity={activity} />
          <h1>你好，我是<span>{ASSISTANT_NAME}</span></h1>
          <p>{!configured ? "选择下方入口，直接填写陌拜记录或订单。"
            : listening ? "我在听，说说这次拜访或订单的情况吧。"
            : voice.phase === "transcribing" ? "我来把语音转成文字，你可以修改后再发送。"
            : canRecord ? "说说拜访情况或订单细节，我来整理成草稿。"
            : "输入拜访情况或订单细节，我来整理成草稿。"}</p>
          <div className={styles.examples}>
            {examples.map(({ title, text: example, icon: Icon, href, detail }) => {
              const card = <>
                <span className={styles.exampleIcon}><Icon size={19} /></span>
                <strong>{title}</strong>
                <ArrowUpRight size={16} className={styles.arrow} />
                <span className={styles.sample}>{configured ? example : detail}</span>
              </>;
              return configured ? (
                <button key={title} type="button" disabled={speaking} onClick={() => {
                  setText(example);
                  setError("");
                  box.current?.focus();
                  requestAnimationFrame(() => box.current?.select());
                }}>{card}</button>
              ) : <Link key={title} href={href}>{card}</Link>;
            })}
          </div>
        </div>
      )}
      <div className={styles.bottom}>
        {error && <div className="notice error mb-2" role="alert">{error}</div>}
        <form className={styles.composer} data-voice={speaking} onSubmit={(event) => {
          event.preventDefault();
          void send();
        }}>
          {!configured && <div role="status" className={styles.setup}><KeyRound size={17} />{notice}</div>}
          <textarea aria-label="输入消息" hidden={!configured} disabled={!configured} value={text} rows={1} maxLength={MAX_MESSAGE_LENGTH} ref={box}
            placeholder="输入陌拜情况或订单信息…" readOnly={!!pending || speaking}
            onChange={(event) => { setText(event.target.value); setError(""); }}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing && event.keyCode !== 229) {
                event.preventDefault();
                void send();
              }
            }} />
          {speaking ? (
            <div className={styles.recording}>
              <button type="button" className="icon-btn" aria-label="取消录音" onClick={voice.cancel}><X size={20} /></button>
              {listening ? (
                <>
                  <span className={styles.wave} aria-hidden="true">{Array.from({ length: 13 }, (_, i) =>
                    <i key={i} style={{ animationDelay: (i * -0.18) + "s" }} />)}</span>
                  <span>00:{String(voice.seconds).padStart(2, "0")}</span>
                  <button type="button" className={styles.stop} aria-label="停止录音" onClick={voice.stop}>
                    <Square size={13} fill="currentColor" />完成
                  </button>
                </>
              ) : <p role="status"><LoaderCircle className="animate-spin" size={16} />
                {voice.phase === "starting" ? "正在开启麦克风…" : "正在转写语音…"}</p>}
            </div>
          ) : (
            <div className={styles.tools}>
              <button type="button" className={styles.mic} onClick={voice.start} disabled={!canRecord || !!pending || text.length >= MAX_MESSAGE_LENGTH}
                aria-label="语音输入" title={notice || speechNotice || "语音输入，最长 60 秒"}><Mic size={18} />语音输入</button>
              {text.length > MAX_MESSAGE_LENGTH - 200 && <span className="meta">{text.length} / {MAX_MESSAGE_LENGTH}</span>}
              <button className={styles.send} type="submit" disabled={!configured || !text.trim() || !!pending} aria-label="发送">
                {pending ? <LoaderCircle size={18} className="animate-spin" /> : <ArrowUp size={19} />}发送
              </button>
            </div>
          )}
        </form>
        <p className={styles.hint} role="status">
          {!configured ? "配置并重启服务后即可使用文字和语音输入"
            : speechNotice ? <><KeyRound size={14} />{speechNotice}</>
            : speaking ? <><Check size={14} />{speechLabel} 转写 · 最长 60 秒，转写后可修改</>
            : <><ShieldCheck size={14} />{speechLabel} 转写语音 · 发送后由 {model} 识别</>}
        </p>
      </div>
    </main>
  );
}
