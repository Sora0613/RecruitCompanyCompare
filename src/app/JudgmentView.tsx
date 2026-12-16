import { ChevronLeft, ExternalLink } from "lucide-react";
import { useMemo } from "react";
import { judgeCompany, CRITERION_LABELS, RED_FLAG_LABELS, VERDICT_LABELS } from "../core";
import type { Company, JudgeContext, Violation } from "../core";
import { CriterionIcon } from "./components/CriterionIcon";
import { StatusMark } from "./components/StatusMark";
import { VERDICT_ICONS } from "./components/VerdictBadge";
import { DISCLAIMER_NOTE, VIOLATION_ITEM_LABEL, VIOLATION_SOURCE_NOTE, HOLDING_COMPANY_NOTE, HOLDING_COMPANY_RATIO, SOURCE_URLS, UNCOVERED_ITEMS_NOTE, VIOLATION_NOTE } from "./constants";
import { formatDate, formatEdinetSource, formatIndustryRank, formatMonth } from "./format";

interface Props {
  company: Company;
  ctx: JudgeContext;
  mhlwAsOf: string | null;
  onBack: () => void;
}

/** 新しい公表日順。同じ内容の事案があっても key が重複しないよう通し番号を付ける */
function sortedViolations(vs: Violation[]): { key: string; v: Violation }[] {
  const seen = new Map<string, number>();
  return [...vs]
    .sort((a, b) => b.publishedDate.localeCompare(a.publishedDate))
    .map((v) => {
      const base = [v.publishedDate, v.bureau, v.law, v.location ?? "", v.summary].join("|");
      const n = seen.get(base) ?? 0;
      seen.set(base, n + 1);
      return { key: `${base}#${n}`, v };
    });
}

function SourceLink({ href, label }: { href: string; label: string }) {
  return (
    <a href={href} target="_blank" rel="noreferrer">
      {label}
      <ExternalLink size={14} aria-hidden="true" />
    </a>
  );
}

function employeesText(c: Company): string | null {
  if (c.consolidatedEmployees !== null) return `従業員 ${c.consolidatedEmployees.toLocaleString("ja-JP")}人（グループ全体）`;
  if (c.employees !== null) return `従業員 ${c.employees.toLocaleString("ja-JP")}人`;
  return null;
}

function isHoldingLike(c: Company): boolean {
  return (
    c.employees !== null &&
    c.employees > 0 &&
    c.consolidatedEmployees !== null &&
    c.consolidatedEmployees >= c.employees * HOLDING_COMPANY_RATIO
  );
}

export function JudgmentView({ company: c, ctx, mhlwAsOf, onBack }: Props) {
  const j = useMemo(() => judgeCompany(c, ctx), [c, ctx]);
  const violations = useMemo(() => sortedViolations(c.violations), [c.violations]);
  const meta = [c.industry, c.prefecture].filter(Boolean).join("・");
  const VerdictIcon = VERDICT_ICONS[j.verdict];
  return (
    <article className="judgment">
      <button type="button" className="back" onClick={onBack}>
        <ChevronLeft size={20} aria-hidden="true" />
        もどる
      </button>
      <h2 className="company-name">{c.name}</h2>
      {meta && <p className="meta">（{meta}）</p>}
      {employeesText(c) && <p className="meta">{employeesText(c)}</p>}

      <div className={`verdict ${j.verdict}`} data-testid="verdict">
        <VerdictIcon size={40} aria-hidden="true" />
        <div>
          <div className="verdict-text">{VERDICT_LABELS[j.verdict]}</div>
          <p className="cleared">
            {j.totalCount}項目中 {j.passedCount}項目が基準内
          </p>
        </div>
      </div>
      <p className="sub note-small">{DISCLAIMER_NOTE}</p>

      <ul className="criteria">
        {j.criteria.map((r) => (
          <li key={r.key} className={`criterion ${r.status}`} data-testid={`criterion-${r.key}`}>
            <span className="criterion-icon">
              <CriterionIcon criterion={r.key} />
            </span>
            <span className="criterion-name">{CRITERION_LABELS[r.key]}</span>
            <span className="criterion-value">{r.valueText}</span>
            <StatusMark status={r.status} />
            <span className="sub criterion-sub">
              {r.thresholdText}
              {r.industryTopPercent !== null && `（${formatIndustryRank(r.industryTopPercent)}）`}
            </span>
          </li>
        ))}
      </ul>

      <p className="sub note-small">{UNCOVERED_ITEMS_NOTE}</p>
      {isHoldingLike(c) && <p className="sub note-small">{HOLDING_COMPANY_NOTE}</p>}

      {j.redFlags.length > 0 && (
        <section className="box warn">
          <h3>確認しておきたい点（公開データより）</h3>
          <ul>
            {j.redFlags.map((f) => (
              <li key={f}>{RED_FLAG_LABELS[f]}</li>
            ))}
          </ul>
        </section>
      )}

      {violations.length > 0 && (
        <section className="box">
          <h3>厚生労働省の公表事案</h3>
          <ul className="plain">
            {violations.map(({ key, v }) => (
              <li key={key} data-testid="violation-item">
                <p>
                  {VIOLATION_ITEM_LABEL}（{formatMonth(v.publishedDate)}公表・{v.bureau}）
                </p>
                <p className="sub">違反法条：{v.law}</p>
                <p className="sub">概要：{v.summary}</p>
                {v.location && <p className="sub">所在地：{v.location}</p>}
              </li>
            ))}
          </ul>
          <p className="sub note-small">{VIOLATION_SOURCE_NOTE}{VIOLATION_NOTE}</p>
        </section>
      )}

      <section className="box sources">
        <h3>出典と時点</h3>
        <ul className="plain">
          {c.sources.edinet && (
            <li>
              {formatEdinetSource(c.sources.edinet)}{" "}
              <SourceLink href={SOURCE_URLS.edinet} label="EDINET（公式サイト）" />
            </li>
          )}
          {c.sources.gbiz && (
            <li>
              gBizINFO（{formatDate(c.sources.gbiz.fetchedAt)}取得）{" "}
              <SourceLink href={SOURCE_URLS.gbiz} label="gBizINFO（公式サイト）" />
            </li>
          )}
          {mhlwAsOf && (
            <li>
              厚生労働省 公表事案（{formatDate(mhlwAsOf)}掲載）{" "}
              <SourceLink href={SOURCE_URLS.mhlw} label="厚生労働省（公式サイト）" />
            </li>
          )}
        </ul>
      </section>
    </article>
  );
}
