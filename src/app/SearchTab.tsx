import { useMemo, useState } from "react";
import { searchCompanies } from "../core";
import type { Company } from "../core";

interface Props {
  companies: Company[];
  onSelect: (c: Company) => void;
}

export function SearchTab({ companies, onSelect }: Props) {
  const [query, setQuery] = useState("");
  const results = useMemo(() => (query.trim() ? searchCompanies(companies, query) : []), [companies, query]);
  return (
    <section>
      <label htmlFor="q" className="label">
        会社をさがす
      </label>
      <input
        id="q"
        type="search"
        className="search"
        placeholder="会社名 または 証券コード"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        autoComplete="off"
      />
      {query.trim() && results.length === 0 && <p className="note">見つかりませんでした。別の言葉で試してください。</p>}
      <ul className="list">
        {results.map((c) => (
          <li key={c.edinetCode}>
            <button type="button" className="row" onClick={() => onSelect(c)}>
              <span className="row-name">{c.name}</span>
              <span className="sub">
                {c.industry}
                {c.secCode ? `・${c.secCode}` : ""}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
