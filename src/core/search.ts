import { SEARCH_MAX_RESULTS } from "./constants";
import { normalizeForSearch } from "./normalize";
import type { Company } from "./types";

interface Entry {
  company: Company;
  /** 正規化した社名・読み（読みがなければ社名のみ） */
  targets: string[];
  nameLength: number;
}

export interface SearchIndex {
  entries: Entry[];
}

/** 社名・読みの正規化と社名長を事前計算する */
export function createSearchIndex(companies: Company[]): SearchIndex {
  return {
    entries: companies.map((company) => {
      const name = normalizeForSearch(company.name);
      const targets = [name];
      if (company.nameKana) targets.push(normalizeForSearch(company.nameKana));
      return { company, targets, nameLength: name.length };
    }),
  };
}

interface Hit {
  company: Company;
  rank: 0 | 1;
  nameLength: number;
}

/** 会社検索。数字のみなら証券コード前方一致、それ以外は社名/読みの部分一致（前方一致優先） */
export function searchIndex(
  index: SearchIndex,
  query: string,
  limit: number = SEARCH_MAX_RESULTS,
): Company[] {
  const q = normalizeForSearch(query);
  if (q === "") return [];
  const numeric = /^[0-9]+$/.test(q);
  const hits: Hit[] = [];
  for (const { company, targets, nameLength } of index.entries) {
    if (numeric) {
      if (company.secCode !== null && company.secCode.startsWith(q)) {
        hits.push({ company, rank: 0, nameLength });
      }
      continue;
    }
    if (targets.some((t) => t.startsWith(q))) hits.push({ company, rank: 0, nameLength });
    else if (targets.some((t) => t.includes(q))) hits.push({ company, rank: 1, nameLength });
  }
  hits.sort((a, b) => a.rank - b.rank || a.nameLength - b.nameLength);
  return hits.slice(0, limit).map((h) => h.company);
}

/** 互換用。繰り返し検索するなら createSearchIndex + searchIndex を使うこと */
export function searchCompanies(
  companies: Company[],
  query: string,
  limit: number = SEARCH_MAX_RESULTS,
): Company[] {
  return searchIndex(createSearchIndex(companies), query, limit);
}
