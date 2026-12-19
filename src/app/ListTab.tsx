import { useMemo, useState } from "react";
import { judgeCompany } from "../core";
import type { Company, JudgeContext, Judgment } from "../core";
import { CompanyRow } from "./components/CompanyRow";
import { VerdictBadge } from "./components/VerdictBadge";
import { DISCLAIMER_NOTE, OK_ONLY_EMPTY_HINT, PAGE_SIZE } from "./constants";
import type { ListFilters } from "./route";

interface Props {
  companies: Company[];
  ctx: JudgeContext;
  filters: ListFilters;
  onFiltersChange: (f: ListFilters) => void;
}

interface Row {
  c: Company;
  j: Judgment;
}

function Rows({ rows }: { rows: Row[] }) {
  const [limit, setLimit] = useState(PAGE_SIZE);
  const shown = rows.slice(0, limit);
  const rest = rows.length - shown.length;
  return (
    <>
      <ul className="list">
        {shown.map(({ c, j }) => (
          <CompanyRow
            key={c.edinetCode}
            company={c}
            meta={`${c.industry}${c.prefecture ? `・${c.prefecture}` : ""}`}
            trailing={
              <span className="row-verdict">
                <VerdictBadge verdict={j.verdict} />
                <span className="count">
                  {j.passedCount}/{j.totalCount}
                </span>
              </span>
            }
          />
        ))}
      </ul>
      {rest > 0 && (
        <button type="button" className="btn more" onClick={() => setLimit(limit + PAGE_SIZE)}>
          もっと見る（残り{rest}社）
        </button>
      )}
    </>
  );
}

export function ListTab({ companies, ctx, filters, onFiltersChange }: Props) {
  const { industry, prefecture, okOnly } = filters;

  const industries = useMemo(() => [...new Set(companies.map((c) => c.industry))].sort(), [companies]);
  const prefectures = useMemo(
    () => [...new Set(companies.map((c) => c.prefecture).filter((p): p is string => !!p))].sort(),
    [companies],
  );

  // 全社の判定は1回だけ計算し、後段で絞り込む
  const judged = useMemo<Row[]>(
    () => companies.map((c) => ({ c, j: judgeCompany(c, ctx) })).sort((a, b) => b.j.score - a.j.score),
    [companies, ctx],
  );
  const matched = useMemo(
    () => judged.filter(({ c }) => (!industry || c.industry === industry) && (!prefecture || c.prefecture === prefecture)),
    [judged, industry, prefecture],
  );
  const rows = useMemo(() => (okOnly ? matched.filter((r) => r.j.verdict === "ok") : matched), [matched, okOnly]);

  return (
    <section>
      <div className="filters">
        <label>
          <span className="label">業種</span>
          <select value={industry} onChange={(e) => onFiltersChange({ ...filters, industry: e.target.value })}>
            <option value="">すべて</option>
            {industries.map((i) => (
              <option key={i}>{i}</option>
            ))}
          </select>
        </label>
        <label>
          <span className="label">都道府県</span>
          <select value={prefecture} onChange={(e) => onFiltersChange({ ...filters, prefecture: e.target.value })}>
            <option value="">すべて</option>
            {prefectures.map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
        </label>
        <label className="check">
          <input type="checkbox" checked={okOnly} onChange={(e) => onFiltersChange({ ...filters, okOnly: e.target.checked })} />
          <span>すべての項目が基準内の会社だけ表示</span>
        </label>
      </div>
      <p className="sub">都道府県は本社の所在地です</p>
      <p className="sub note-small">{DISCLAIMER_NOTE}</p>
      <p className="note">{rows.length}社</p>
      {rows.length === 0 && <p className="note">条件に合う会社がありません。条件をゆるめてみてください。</p>}
      {rows.length === 0 && okOnly && matched.length > 0 && <p className="note">{OK_ONLY_EMPTY_HINT}</p>}
      <Rows key={`${industry}|${prefecture}|${okOnly}`} rows={rows} />
    </section>
  );
}
