import { useCallback, useState } from "react";
import { DEFAULT_SETTINGS } from "../core";
import type { Strictness, UserSettings } from "../core";

export const SETTINGS_KEY = "recruit-settings-v1";

export type AdjustableKey = "salary" | "holiday" | "tenure";
export const ADJUSTABLE: AdjustableKey[] = ["salary", "holiday", "tenure"];

const isStrictness = (v: unknown): v is Strictness => v === "loose" || v === "normal" || v === "strict";

export function loadSettings(): UserSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const s = (JSON.parse(raw) as { strictness?: Record<string, unknown> } | null)?.strictness;
    const next = { ...DEFAULT_SETTINGS.strictness };
    for (const k of ADJUSTABLE) {
      const v = s?.[k];
      if (isStrictness(v)) next[k] = v;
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
