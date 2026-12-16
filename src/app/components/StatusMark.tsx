import { Check, Minus, X } from "lucide-react";
import type { CriterionStatus } from "../../core";

const STATUS_TEXT: Record<CriterionStatus, string> = { pass: "基準内", fail: "基準外", nodata: "データなし" };
const STATUS_ICON = { pass: Check, fail: X, nodata: Minus } as const;

export function StatusMark({ status }: { status: CriterionStatus }) {
  const Icon = STATUS_ICON[status];
  return (
    <span className={`mark ${status}`}>
      <Icon size={20} strokeWidth={2.5} aria-hidden="true" />
      <span className="mark-text">{STATUS_TEXT[status]}</span>
    </span>
  );
}
