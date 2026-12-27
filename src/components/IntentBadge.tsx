import { getIntent } from "@/lib/intent";

export default function IntentBadge({ level }: { level: number }) {
  const intent = getIntent(level);
  return (
    <span className="badge" data-tone={intent.tone} title={intent.desc}>
      <span className="dot" />
      <span className="sr-only">意愿 {intent.level} 档</span>{intent.label}
    </span>
  );
}
