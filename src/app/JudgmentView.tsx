import { CRITERION_LABELS, RED_FLAG_LABELS, VERDICT_LABELS } from "../core";
import type { Company, CriterionKey, CriterionStatus, Judgment } from "../core";
import { formatDate, formatIndustryRank, formatMonth } from "./format";

const ICONS: Record<CriterionKey, string> = {
  salary: "💰",
  holiday: "🏖",
  stability: "🏢",
  tenure: "👥",
  violation: "⚠️",
};
const STATUS_MARK: Record<CriterionStatus, string> = { pass: "✅", fail: "❌", nodata: "―" };
const STATUS_TEXT: Record<CriterionStatus, string> = { pass: "クリア", fail: "未達", nodata: "データなし" };

export function VerdictBadge({ verdict }: { verdict: Judgment["verdict"] }) {
  return <span className={`badge ${verdict}`}>{VERDICT_LABELS[verdict]}</span>;
}

interface Props {
  company: Company;
  judgment: Judgment;
  mhlwAsOf: string | null;
  onBack: () => void;
}

export function JudgmentView({ company: c, judgment: j, mhlwAsOf, onBack }: Props) {
  const meta = [c.industry, c.prefecture].filter(Boolean).join("・");
  return (
    <article className="judgment">
      <button type="button" className="btn" onClick={onBack}>
        もどる
      </button>
      <h2 className="company-name">{c.name}</h2>
      <p className="meta">（{meta}）</p>

      <div className={`verdict ${j.verdict}`} data-testid="verdict">
        {VERDICT_LABELS[j.verdict]}
      </div>
      <p className="cleared">
        条件 {j.passedCount}/{j.totalCount} クリア
      </p>

      <ul className="criteria">
        {j.criteria.map((r) => (
          <li key={r.key} className={`criterion ${r.status}`} data-testid={`criterion-${r.key}`}>
            <div className="criterion-head">
              <span aria-hidden="true">{ICONS[r.key]}</span>
              <span className="criterion-name">{CRITERION_LABELS[r.key]}</span>
              <span className="mark" aria-label={STATUS_TEXT[r.status]}>
                {STATUS_MARK[r.status]}
              </span>
            </div>
            <div>{r.valueText}</div>
            <div className="sub">{r.thresholdText}</div>
            {r.industryTopPercent !== null && (
              <div className="sub">{formatIndustryRank(r.industryTopPercent)}</div>
            )}
          </li>
        ))}
      </ul>

      {j.redFlags.length > 0 && (
        <section className="box warn">
          <h3>気をつけたい点</h3>
          <ul>
            {j.redFlags.map((f) => (
              <li key={f}>{RED_FLAG_LABELS[f]}</li>
            ))}
          </ul>
        </section>
      )}

      {c.violations.length > 0 && (
        <section className="box">
          <h3>厚労省の公表事案</h3>
          <ul className="plain">
            {c.violations.map((v, i) => (
              <li key={i}>
                <p>
                  厚労省の公表事案に掲載あり（{formatMonth(v.publishedDate)}公表・{v.bureau}）
                </p>
                <p className="sub">違反法条：{v.law}</p>
                <p className="sub">概要：{v.summary}</p>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="box sources">
        <h3>出典と時点</h3>
        <ul className="plain">
          {c.sources.edinet && (
            <li>
              有価証券報告書（{formatMonth(c.sources.edinet.periodEnd)}期）{" "}
              <a href="https://disclosure2.edinet-fsa.go.jp/" target="_blank" rel="noreferrer">
                EDINET（公式サイト）
              </a>
            </li>
          )}
          {c.sources.gbiz && (
            <li>
              gBizINFO（{formatDate(c.sources.gbiz.fetchedAt)}取得）{" "}
              <a href="https://info.gbiz.go.jp/" target="_blank" rel="noreferrer">
                gBizINFO（公式サイト）
              </a>
            </li>
          )}
          {mhlwAsOf && (
            <li>
              厚労省 公表事案（{formatDate(mhlwAsOf)}掲載）{" "}
              <a href="https://www.mhlw.go.jp/kinkyu/151106.html" target="_blank" rel="noreferrer">
                厚生労働省（公式サイト）
              </a>
            </li>
          )}
        </ul>
      </section>
    </article>
  );
}
