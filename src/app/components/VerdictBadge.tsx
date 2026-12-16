import { CircleCheck, OctagonAlert, TriangleAlert } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { VERDICT_LABELS } from "../../core";
import type { Judgment } from "../../core";

export const VERDICT_ICONS: Record<Judgment["verdict"], LucideIcon> = {
  ok: CircleCheck,
  conditional: TriangleAlert,
  caution: OctagonAlert,
};

export function VerdictBadge({ verdict, size = 18 }: { verdict: Judgment["verdict"]; size?: number }) {
  const Icon = VERDICT_ICONS[verdict];
  return (
    <span className={`badge ${verdict}`}>
      <Icon size={size} aria-hidden="true" />
      {VERDICT_LABELS[verdict]}
    </span>
  );
}
