// バッチ（batch/）と画面（src/app/）が共有するデータ契約。
// 変更する場合は docs/SPEC.md も合わせて更新すること。

/** 法令違反の公表事案（厚労省「労働基準関係法令違反に係る公表事案」） */
export interface Violation {
  /** 公表日 YYYY-MM-DD */
  publishedDate: string;
  /** 公表した労働局（例: 東京労働局） */
  bureau: string;
  /** 違反法条（PDF記載のまま） */
  law: string;
  /** 事案概要（PDF記載のまま） */
  summary: string;
  /** 事業場所在地（PDF記載のまま）。本社と別の場所の事案もあるため画面に表示して確認できるようにする */
  location?: string;
}

export interface SourceInfo {
  /** EDINET: 有価証券報告書の書類管理番号と対象期間 */
  edinet?: { docId: string; periodEnd: string };
  /** gBizINFO 職場情報の取得日 YYYY-MM-DD */
  gbiz?: { fetchedAt: string };
}

/** 1社分のデータ。取れなかった値は null（0 で埋めない） */
export interface Company {
  edinetCode: string;
  /** 4桁の証券コード（EDINETの5桁コードの末尾0を除いたもの） */
  secCode: string | null;
  /** 13桁の法人番号 */
  corporateNumber: string | null;
  name: string;
  /** 社名の読み（カタカナ）。取得できなければ null */
  nameKana: string | null;
  /** 東証33業種などEDINETの提出者業種 */
  industry: string;
  /** 本社所在地の都道府県（例: 東京都） */
  prefecture: string | null;

  /** 従業員数（提出会社単体） */
  employees: number | null;
  /** 平均年齢（歳） */
  averageAge: number | null;
  /** 平均勤続年数（年） */
  averageTenureYears: number | null;
  /** 平均年間給与（円） */
  averageAnnualSalaryYen: number | null;
  /** 当期純利益（または親会社株主に帰属する当期純利益）の推移。古い→新しい順、最大5期 */
  netIncomeHistory: (number | null)[];
  /** 継続企業の前提に関する注記（GC注記）の有無 */
  goingConcernNote: boolean | null;

  /** 月平均所定外労働時間（残業時間, gBizINFO 職場情報） */
  overtimeHoursPerMonth: number | null;
  /** 有給休暇取得率（0〜100の%）。現状ソースなしで常に null（将来ソースが見つかれば対応） */
  paidLeaveRate: number | null;

  /** 厚労省の公表事案。該当なしは空配列 */
  violations: Violation[];

  sources: SourceInfo;
}

export interface Dataset {
  /** データ生成日時 ISO8601 */
  generatedAt: string;
  /** 厚労省 公表事案PDFの掲載日 YYYY-MM-DD（取得できなければ null） */
  mhlwAsOf: string | null;
  /** 仮データなら true（画面に「サンプルデータ」と表示する） */
  isMock: boolean;
  companies: Company[];
}

// ---- 判定（src/core が実装し、画面が使う） ----

export type Strictness = "loose" | "normal" | "strict";

/** 判定項目 */
export type CriterionKey = "salary" | "holiday" | "stability" | "tenure" | "violation";

export interface UserSettings {
  /** 項目ごとの厳しさ。stability・violation は固定判定なので対象外 */
  strictness: Record<"salary" | "holiday" | "tenure", Strictness>;
}

/** 厳しさを調整できる項目のキー */
export type AdjustableKey = keyof UserSettings["strictness"];

export type CriterionStatus = "pass" | "fail" | "nodata";

export interface CriterionResult {
  key: CriterionKey;
  status: CriterionStatus;
  /** 画面表示用の短い文（例: "平均年収 720万円"） */
  valueText: string;
  /** 基準の説明（例: "基準 600万円以上"） */
  thresholdText: string;
  /** 業種内の順位（上位何%か, 0〜100）。比較できなければ null */
  industryTopPercent: number | null;
}

/** 「変な会社」に該当する理由 */
export type RedFlag = "consecutiveLosses" | "goingConcern" | "tooSmall" | "highTurnoverSign";

export type Verdict = "ok" | "conditional" | "caution";

export interface Judgment {
  verdict: Verdict;
  /** pass した項目数 / 判定項目数（5） */
  passedCount: number;
  totalCount: number;
  criteria: CriterionResult[];
  redFlags: RedFlag[];
  /** 一覧の並び順に使うスコア（大きいほど上）。 */
  score: number;
}
