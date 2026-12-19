import { useCallback, useState } from "react";
import { ADJUSTABLE_CRITERIA, DEFAULT_SETTINGS } from "../core";
import type { AdjustableKey, Strictness, UserSettings } from "../core";

export const SETTINGS_KEY = "recruit-settings-v1";

const isStrictness = (v: unknown): v is Strictness => v === "loose" || v === "normal" || v === "strict";

/** 古いキー（stability など）や不正な値は無視して読み込む */
export function loadSettings(): UserSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed: unknown = JSON.parse(raw);
    const s = (parsed as { strictness?: Record<string, unknown> } | null)?.strictness;
    const next = { ...DEFAULT_SETTINGS.strictness };
    if (typeof s === "object" && s !== null) {
      for (const k of ADJUSTABLE_CRITERIA) {
        const v = s[k];
        if (isStrictness(v)) next[k] = v;
      }
    }
    return { strictness: next };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(s: UserSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
  } catch {
    // 保存できなくても動作は続ける
  }
}

export function useSettings(): [UserSettings, (key: AdjustableKey, v: Strictness) => void] {
  const [settings, setSettings] = useState<UserSettings>(loadSettings);
  const update = useCallback((key: AdjustableKey, v: Strictness) => {
    setSettings((prev) => {
      const next = { strictness: { ...prev.strictness, [key]: v } };
      saveSettings(next);
      return next;
    });
  }, []);
  return [settings, update];
}
