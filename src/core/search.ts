import { SEARCH_MAX_RESULTS } from "./constants";
import { normalizeForSearch } from "./normalize";
import type { Company } from "./types";

interface Hit {
  company: Company;
  rank: 0 | 1;
  nameLength: number;
}

/** 会社検索。数字のみなら証券コード前方一致、それ以外は社名/読みの部分一致（前方一致優先） */
export function searchCompanies(
  companies: Company[],
  query: string,
  limit: number = SEARCH_MAX_RESULTS,
): Company[] {
  const q = normalizeForSearch(query);
  if (q === "") return [];
  const numeric = /^[0-9]+$/.test(q);
  const hits: Hit[] = [];
  for (const company of companies) {
    const nameLength = normalizeForSearch(company.name).length;
    if (numeric) {
      if (company.secCode !== null && company.secCode.startsWith(q)) {
        hits.push({ company, rank: 0, nameLength });
      }
      continue;
    }
    const targets = [company.name, company.nameKana ?? ""].map(normalizeForSearch);
    if (targets.some((t) => t.startsWith(q))) hits.push({ company, rank: 0, nameLength });
    else if (targets.some((t) => t.includes(q))) hits.push({ company, rank: 1, nameLength });
  }
  hits.sort((a, b) => a.rank - b.rank || a.nameLength - b.nameLength);
  return hits.slice(0, limit).map((h) => h.company);
}
