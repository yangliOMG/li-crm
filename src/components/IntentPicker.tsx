"use client";

import { useState } from "react";
import { getIntent, INTENT_LEVELS } from "@/lib/intent";
import styles from "./Visit.module.css";

export default function IntentPicker({ initial }: { initial: number }) {
  const [level, setLevel] = useState(initial);
  return (
    <fieldset className={styles.choices}>
      <legend className="sr-only">拜访意愿</legend>
      {INTENT_LEVELS.map((intent) => (
        <label key={intent.level} data-tone={intent.tone}>
          <input type="radio" name="intentLevel" value={intent.level} aria-label={intent.level + " " + intent.label}
            checked={level === intent.level} onChange={() => setLevel(intent.level)} />
          <span>{intent.level}</span>
          <div className="max-sm:hidden">{intent.label}</div>
          <div className="sm:hidden">{intent.short}</div>
        </label>
      ))}
      <p aria-live="polite" className="meta"><span className="sm:hidden">{getIntent(level).label} · </span>{getIntent(level).desc}</p>
    </fieldset>
  );
}
