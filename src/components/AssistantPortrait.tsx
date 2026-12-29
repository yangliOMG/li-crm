import { useId } from "react";
import girl from "@/assets/gpt-girl.png";
import { ASSISTANT_NAME } from "@/lib/app-config";
import styles from "./AssistantPortrait.module.css";

export const activities = {
  idle: "等你输入",
  starting: "正在开启麦克风",
  listening: "正在倾听",
  transcribing: "正在转写语音",
  thinking: "正在思考",
  working: "正在整理信息",
  ready: "草稿待核对",
  unsupported: "暂不支持这项任务",
  error: "请重试",
};

export type Activity = keyof typeof activities;

function Notepad() {
  return (
    <g transform="translate(353 79) rotate(7 48 58)" strokeLinejoin="round" strokeLinecap="round">
      <rect x="1" y="4" width="94" height="112" rx="13" fill="#9acec1" stroke="#307d79" strokeWidth="4" />
      <rect x="8" y="7" width="80" height="100" rx="9" fill="#fff" />
      <rect x="28" y="0" width="40" height="17" rx="7" fill="#c8f8e1" stroke="#34827b" strokeWidth="4" />
      {[35, 61, 87].map((y) => (
        <g key={y} transform={`translate(20 ${y})`} strokeWidth="5" fill="none">
          <path d="M0 0l5 5 10-12" stroke="#238b70" />
          <path className={styles.ink} d="M25 0h28" stroke="#7971ae" />
        </g>
      ))}
      <g className={styles.pen}>
        <path d="M0 0l3-17 37-45q4-5 9 0l5 4q4 4 1 8L18-5Z" fill="#ffdd91" stroke="#645084" strokeWidth="3.8" />
        <path d="M4-17 18-5M33-53l14 12" stroke="#645084" strokeWidth="4" />
      </g>
    </g>
  );
}

function Thought({ activity }: { activity: Activity }) {
  if (activity === "idle") return null;
  if (activity === "transcribing" || activity === "working") return <Notepad />;
  const listening = activity === "listening" || activity === "starting";
  const ready = activity === "ready";
  const question = activity === "unsupported" || activity === "error";
  return (
    <g transform="translate(404 152)">
      <g className={styles.bubble}>
        <path d="M-48-37q-12 0-12 17v40q0 16 18 16h12l-5 15 25-15h52q18 0 18-16v-40q0-17-18-17Z"
          strokeWidth="4" fill="white" stroke={question ? "#d39b59" : ready || listening ? "#67baa0" : "#a79cde"} />
        {activity === "thinking" && [-26, 0, 26].map((x, i) => (
          <circle className={styles.dot} key={x} cx={x} r="8" fill="#7967bc" style={{ animationDelay: i * .15 + "s" }} />
        ))}
        {listening && [12, 28, 43, 22, 34, 17, 10].map((h, i) => (
          <rect className={styles.wave} key={i} x={i * 12 - 39} y={-h / 2} width="7" height={h}
            rx="3.5" fill="#0d957b" style={{ animationDelay: i * -.26 + "s" }} />
        ))}
        {ready && <path className={styles.check} d="M-22 0l15 14 28-31" stroke="#078264" strokeWidth="10"
          strokeLinecap="round" strokeLinejoin="round" fill="none" />}
        {question && <path d={activity === "error" ? "M0-20V4M0 19v.1" : "M-13-10c0-16 26-17 26-2C13-1 0-2 0 5M0 19v.1"}
          fill="none" stroke="#b17031" strokeLinecap="round" strokeWidth="8" />}
      </g>
    </g>
  );
}

// 只在当前助手上播放动画，历史消息使用同一张图中的静态头像。
export function ReplyAvatar({ className }: { className: string }) {
  return (
    <svg aria-hidden="true" className={className} viewBox="156 46 182 182">
      <image href={girl.src} width={girl.width} height={girl.height} />
    </svg>
  );
}

export default function AssistantPortrait({ activity, className }: { activity: Activity; className: string }) {
  const id = useId();
  const source = "#" + id + "girl";
  const url = (part: string) => `url(#${id}${part})`;
  return (
    <svg viewBox="0 0 520 358" role="img" aria-label={ASSISTANT_NAME + "，" + activities[activity]}
      className={styles.scene + " " + className} data-activity={activity} focusable="false">
      <defs>
        <image id={id + "girl"} href={girl.src} width={girl.width} height={girl.height} />
        <linearGradient id={id + "sky"} x2=".9" y2=".5">
          <stop stopColor="#c7f1e3" /><stop offset=".55" stopColor="#e3edf9" /><stop offset="1" stopColor="#e9dfff" />
        </linearGradient>
        <clipPath id={id + "frame"}>
          <path d="M0 0H520V224H425C381 394 136 394 92 224H0Z" />
        </clipPath>
        {/* 裁切坐标对应原画的 527 × 751 像素，头部和手腕在关节处略有重叠。 */}
        <clipPath id={id + "body"}>
          <path clipRule="evenodd" d="M36 411Q57 356 85 337L131 301L125 300Q138 299 142 291Q118 273 148 253Q140 253 138 240Q148 256 172 237L185 211Q166 216 161 206Q178 214 190 182L201 148L308 141L336 169Q366 192 348 212L366 238L371 238Q364 256 375 255L374 262Q390 278 381 293L431 332L458 412Z
            M144 284Q129 265 161 258ZM337 181Q353 196 343 204ZM344 218Q361 230 356 242Z" />
        </clipPath>
        <clipPath id={id + "head"}>
          <path clipRule="evenodd" d="M187 193Q164 181 187 130L175 113L177 96Q200 69 186 46Q210 53 203 84Q213 73 225 71C211 52 235 27 253 51C234 34 222 61 231 68Q262 58 289 77Q265 39 298 25Q282 50 310 63L318 84L315 101Q349 146 338 162Q350 172 359 161Q355 176 337 171L324 171L307 205L282 209L272 191L251 195L225 190L207 211L188 202Z
            M188 186Q172 178 190 146ZM325 127Q341 146 335 156Z" />
        </clipPath>
        <clipPath id={id + "hand"}>
          <path d="M367 240Q373 226 380 225Q391 222 400 212Q405 210 404 216L395 228Q399 231 415 229Q425 230 423 235Q416 235 392 251L373 255Q366 253 367 240Z" />
        </clipPath>
        <clipPath id={id + "cloud"}>
          <path d="M400 163Q395 153 406 148Q410 135 422 140Q436 135 440 151Q451 160 442 171Q440 184 425 181Q416 187 409 179Q398 179 400 163Z" />
        </clipPath>
      </defs>

      <ellipse cx="258" cy="196" rx="169" ry="153" fill={url("sky")} />
      <ellipse cx="257" cy="197" rx="183" ry="152" fill="none" stroke="#bebbe7" strokeWidth="2" strokeDasharray="3 9" transform="rotate(-19 257 197)" />
      <g fill="#fff">
        <circle cx="129" cy="158" r="6" /><circle cx="371" cy="136" r="4" /><circle cx="160" cy="101" r="3" />
      </g>
      <g clipPath={url("frame")}>
        <g className={styles.breathe}>
          <use href={source} clipPath={url("body")} />
          <g className={styles.head}>
            <use href={source} clipPath={url("head")} />
            <g className={styles.blink}>
              <path fill="#ffefed" d="M212 162Q221 149 236 157Q241 173 224 173ZM257 155Q261 139 287 144Q279 167 262 163Z" />
              <path d="M211 162q10 7 24-1q-10 10-21 4l2-1ZM258 156q14 1 26-10l-3 5h2q-14 10-25 5" fill="#674664" />
            </g>
            {(activity === "idle" || activity === "ready") &&
              <path d="M248 181q4 2 8-2" stroke="#b97d8d" strokeWidth="1.2" fill="none" strokeLinecap="round" />}
          </g>
          <g className={styles.hand}><use href={source} clipPath={url("hand")} /></g>
        </g>
      </g>
      <g className={styles.cloud}>
        <g className={styles.bob}><use href={source} clipPath={url("cloud")} /></g>
      </g>
      <Thought activity={activity} />
      <path className={styles.star} fill="#4cb99f" d="M81 90Q82 111 101 112Q82 113 81 134Q80 113 61 112Q80 111 81 90" />
      <path className={styles.star} fill="#a08add" d="M459 241Q460 259 476 260Q460 261 459 279Q458 261 442 260Q458 259 459 241" />
      <path fill="#f3bb60" d="M134 48l4 12 12 4-12 4-4 12-4-12-12-4 12-4Z" />
      <circle cx="91" cy="251" r="5" fill="#ae9be5" />
      <circle cx="447" cy="226" r="4" fill="#5bc8ad" />
    </svg>
  );
}
