// 公表事案と上場企業の照合（同名の別会社の可能性が残るものは紐づけない）。
//  (a) 正規化社名が完全一致し、事案の所在地の都道府県が会社の本社都道府県と一致
//  (b) 事案名が「会社名＋区切り＋事業場名」で、事業場名が拠点を表す語（工場・支店など）で終わる（別県でも可）
// 会社名（正規化後）が3文字以下の場合は (b) を使わない。本社都道府県が null の会社は (b) のみ。
import type { Violation } from "../../src/core/types";
import { extractPrefecture, normalizeCompanyName } from "../normalize";
import type { MhlwCase } from "./parse";

export type { MhlwCase };

export interface MatchTarget {
  edinetCode: string;
  name: string;
  /** 本社の都道府県（不明は null） */
  prefecture: string | null;
}

/** 事業場名付きの照合を許す会社名（正規化後）の最小文字数。これ以下は完全一致のみ */
const MIN_NAME_LENGTH_FOR_BRANCH_MATCH = 4;

/** 事業場名の末尾（拠点を表す語） */
const BRANCH_SUFFIX = /(工場|支店|営業所|事業所|事業場|作業所|出張所|センター|製作所|製造所|研究所|倉庫|店)$/;

const CORP_FORM_SUFFIX = /(株式会社|有限会社|合同会社|\(株\)|\(有\)|\(合\))$/;
const SEPARATOR = /[\s　/・、,\-－]/;

/** 事案名を「会社名部分」と「事業場名部分」に分ける候補を返す（空白・区切り記号の位置、法人格の直後） */
function splitCandidates(rawName: string): string[] {
  const s = rawName.normalize("NFKC").trim();
  const out: string[] = [];
  for (let i = 1; i < s.length; i++) {
    const head = s.slice(0, i);
    const rest = s.slice(i).replace(/^[\s　/・、,\-－]+/, "");
    if (rest === "") continue;
    if (!BRANCH_SUFFIX.test(rest)) continue;
    if (SEPARATOR.test(s[i]!) || CORP_FORM_SUFFIX.test(head)) out.push(head);
  }
  return out;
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
    const found = new Map<string, MatchTarget>();
    const casePref = extractPrefecture(c.location);
    if (casePref) {
      for (const t of byName.get(normalizeCompanyName(c.name)) ?? []) {
        if (t.prefecture === casePref) found.set(t.edinetCode, t);
      }
    }
    for (const head of splitCandidates(c.name)) {
      const key = normalizeCompanyName(head);
      if (key.length < MIN_NAME_LENGTH_FOR_BRANCH_MATCH) continue;
      for (const t of byName.get(key) ?? []) found.set(t.edinetCode, t);
    }
    for (const t of found.values()) {
      const dedupeKey = `${t.edinetCode}|${c.publishedDate}|${c.law}|${c.location}|${c.summary}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);
      const list = result.get(t.edinetCode) ?? [];
      const v: Violation = { publishedDate: c.publishedDate, bureau: c.bureau, law: c.law, summary: c.summary };
      if (c.location) v.location = c.location;
      list.push(v);
      result.set(t.edinetCode, list);
    }
  }
  for (const list of result.values()) list.sort((a, b) => b.publishedDate.localeCompare(a.publishedDate));
  return result;
}
