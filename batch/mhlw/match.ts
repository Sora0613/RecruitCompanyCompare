// 公表事案と上場企業の照合：「正規化した社名の完全一致」＋「都道府県の一致」。
// 会社側の都道府県が不明（コードリストの所在地に都道府県がなく gBizINFO も取れなかった）場合だけ、
// 所在地（都道府県を除いた部分）の前方一致で代用する。
import type { Violation } from "../../src/core/types";
import { extractPrefecture, normalizeCompanyName, stripPrefecture } from "../normalize";
import type { MhlwCase } from "./parse";

export type { MhlwCase };

export interface MatchTarget {
  edinetCode: string;
  name: string;
  prefecture: string | null;
  /** コードリスト上の所在地（都道府県を含まないことが多い） */
  address: string;
}

export function matchViolations(cases: MhlwCase[], targets: MatchTarget[]): Map<string, Violation[]> {
  const byName = new Map<string, MatchTarget[]>();
  for (const t of targets) {
    const key = normalizeCompanyName(t.name);
    if (!key) continue;
    const list = byName.get(key);
    if (list) list.push(t);
    else byName.set(key, [t]);
  }

  const result = new Map<string, Violation[]>();
  const seen = new Set<string>();
  for (const c of cases) {
    const candidates = byName.get(normalizeCompanyName(c.name));
    if (!candidates) continue;
    const casePref = extractPrefecture(c.location);
    const caseRest = stripPrefecture(c.location);
    for (const t of candidates) {
      const ok = t.prefecture
        ? casePref !== null && casePref === t.prefecture
        : caseRest.length > 0 && stripPrefecture(t.address).startsWith(caseRest);
      if (!ok) continue;
      const dedupeKey = `${t.edinetCode}|${c.publishedDate}|${c.law}|${c.summary}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);
      const list = result.get(t.edinetCode) ?? [];
      list.push({ publishedDate: c.publishedDate, bureau: c.bureau, law: c.law, summary: c.summary });
      result.set(t.edinetCode, list);
    }
  }
  for (const list of result.values()) list.sort((a, b) => b.publishedDate.localeCompare(a.publishedDate));
  return result;
}
