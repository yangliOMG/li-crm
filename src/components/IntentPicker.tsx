"use client";

import { getIntent, INTENT_LEVELS } from "@/lib/intent";
import styles from "./Visit.module.css";

export default function IntentPicker({ level, onChange, locked }: {
  level: number; onChange: (level: number) => void; locked: boolean;
}) {
  return (
    <fieldset className={styles.choices}>
      <legend className="sr-only">拜访意愿</legend>
      {INTENT_LEVELS.map((intent) => (
        <label key={intent.level} data-tone={intent.tone}>
          <input type="radio" name="intentLevel" value={intent.level} aria-label={intent.level + " " + intent.label} required
            disabled={locked && level !== intent.level} checked={level === intent.level} onChange={() => onChange(intent.level)} />
          <span>{intent.level}</span>
          <div className="max-sm:hidden">{intent.label}</div>
          <div className="sm:hidden">{intent.short}</div>
        </label>
      ))}
      <p aria-live="polite" className="meta">
        {level > 0 && <span className="sm:hidden">{getIntent(level).label} · </span>}
        {!level ? "请选择本次拜访的客户意愿" : locked ? "已关联订单，拜访意愿已锁定" : getIntent(level).desc}
      </p>
    </fieldset>
  );
}
