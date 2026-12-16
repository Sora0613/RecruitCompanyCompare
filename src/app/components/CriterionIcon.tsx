import { Building2, CalendarDays, Scale, Users, Wallet } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { CriterionKey } from "../../core";

const ICONS: Record<CriterionKey, LucideIcon> = {
  salary: Wallet,
  holiday: CalendarDays,
  stability: Building2,
  tenure: Users,
  violation: Scale,
};

/** 項目名の隣に置く装飾アイコン（項目名のテキストが意味を持つので aria-hidden） */
export function CriterionIcon({ criterion, size = 22 }: { criterion: CriterionKey; size?: number }) {
  const Icon = ICONS[criterion];
  return <Icon size={size} aria-hidden="true" />;
}
