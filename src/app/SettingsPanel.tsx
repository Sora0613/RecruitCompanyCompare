import { CRITERION_LABELS } from "../core";
import type { Strictness, UserSettings } from "../core";
import { ADJUSTABLE } from "./settings";
import type { AdjustableKey } from "./settings";

const OPTIONS: { value: Strictness; label: string }[] = [
  { value: "loose", label: "ゆるめ" },
  { value: "normal", label: "ふつう" },
  { value: "strict", label: "きびしめ" },
];

interface Props {
  settings: UserSettings;
  onChange: (key: AdjustableKey, v: Strictness) => void;
  onClose: () => void;
}

export function SettingsPanel({ settings, onChange, onClose }: Props) {
  return (
    <section className="panel" aria-label="判定のきびしさ">
      <h2>判定のきびしさ</h2>
      <p className="note">項目ごとに、合格ラインを変えられます。変えるとすぐ判定に反映されます。</p>
      {ADJUSTABLE.map((key) => (
        <div key={key} role="group" aria-label={CRITERION_LABELS[key]} className="seg-block">
          <div className="seg-title">{CRITERION_LABELS[key]}</div>
          <div className="seg">
            {OPTIONS.map((o) => (
              <button
                key={o.value}
                type="button"
                aria-pressed={settings.strictness[key] === o.value}
                onClick={() => onChange(key, o.value)}
              >
                {o.label}
              </button>
            ))}
          </div>
        </div>
      ))}
      <button type="button" className="btn primary" onClick={onClose}>
        とじる
      </button>
    </section>
  );
}
