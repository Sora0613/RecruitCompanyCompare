import { useMemo, useState } from "react";
import { judgeCompany } from "../core";
import type { Company, JudgeContext } from "../core";
import { VerdictBadge } from "./JudgmentView";

interface Props {
  companies: Company[];
  ctx: JudgeContext;
  onSelect: (c: Company) => void;
}

export function ListTab({ companies, ctx, onSelect }: Props) {
  const [industry, setIndustry] = useState("");
  const [prefecture, setPrefecture] = useState("");
  const [okOnly, setOkOnly] = useState(true);

  const industries = useMemo(() => [...new Set(companies.map((c) => c.industry))].sort(), [companies]);
  const prefectures = useMemo(
    () => [...new Set(companies.map((c) => c.prefecture).filter((p): p is string => !!p))].sort(),
    [companies],
  );

  const rows = useMemo(() => {
    return companies
      .filter((c) => (!industry || c.industry === industry) && (!prefecture || c.prefecture === prefecture))
      .map((c) => ({ c, j: judgeCompany(c, ctx) }))
      .filter((r) => !okOnly || r.j.verdict === "ok")
      .sort((a, b) => b.j.score - a.j.score);
  }, [companies, ctx, industry, prefecture, okOnly]);

  return (
    <section>
      <div className="filters">
        <label>
          <span className="label">業種</span>
          <select value={industry} onChange={(e) => setIndustry(e.target.value)}>
            <option value="">すべて</option>
            {industries.map((i) => (
              <option key={i}>{i}</option>
            ))}
          </select>
        </label>
        <label>
          <span className="label">都道府県</span>
          <select value={prefecture} onChange={(e) => setPrefecture(e.target.value)}>
            <option value="">すべて</option>
            {prefectures.map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
        </label>
        <label className="check">
          <input type="checkbox" checked={okOnly} onChange={(e) => setOkOnly(e.target.checked)} />
          <span>応募OKだけ表示</span>
        </label>
      </div>
      <p className="note">{rows.length}社</p>
      {rows.length === 0 && <p className="note">条件に合う会社がありません。条件をゆるめてみてください。</p>}
      <ul className="list">
        {rows.map(({ c, j }) => (
          <li key={c.edinetCode} data-testid="company-row">
            <button type="button" className="row" onClick={() => onSelect(c)}>
              <span className="row-name">{c.name}</span>
              <span className="sub">
                {c.industry}
                {c.prefecture ? `・${c.prefecture}` : ""}
              </span>
              <span className="row-verdict">
                <VerdictBadge verdict={j.verdict} />
                <span className="count">
                  {j.passedCount}/{j.totalCount}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
