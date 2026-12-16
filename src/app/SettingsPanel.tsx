import { ChevronLeft } from "lucide-react";
import { ADJUSTABLE_CRITERIA, CRITERION_LABELS } from "../core";
import type { AdjustableKey, Strictness, UserSettings } from "../core";
import { CriterionIcon } from "./components/CriterionIcon";

const OPTIONS: { value: Strictness; label: string }[] = [
  { value: "loose", label: "ゆるめ" },
  { value: "normal", label: "ふつう" },
  { value: "strict", label: "きびしめ" },
];

interface Props {
  settings: UserSettings;
  onChange: (key: AdjustableKey, v: Strictness) => void;
  onBack: () => void;
}

export function SettingsPanel({ settings, onChange, onBack }: Props) {
  return (
    <section className="panel" aria-label="判定のきびしさ">
      <button type="button" className="back" onClick={onBack}>
        <ChevronLeft size={20} aria-hidden="true" />
        もどる
      </button>
      <h2>判定のきびしさ</h2>
      <p className="note">項目ごとに、合格ラインを変えられます。変えるとすぐ判定に反映されます。</p>
      {ADJUSTABLE_CRITERIA.map((key) => (
        <div key={key} role="group" aria-label={CRITERION_LABELS[key]} className="seg-block">
          <div className="seg-title">
            <CriterionIcon criterion={key} size={20} />
            {CRITERION_LABELS[key]}
          </div>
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
    </section>
  );
}
