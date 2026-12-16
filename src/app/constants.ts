/** 出典サイトのURL */
export const SOURCE_URLS = {
  edinet: "https://disclosure2.edinet-fsa.go.jp/",
  gbiz: "https://info.gbiz.go.jp/",
  mhlw: "https://www.mhlw.go.jp/kinkyu/151106.html",
} as const;

/** 一覧で一度に表示する件数 */
export const PAGE_SIZE = 50;

export const DATA_URL = "./data/companies.json";

export const VIOLATION_NOTE =
  "事業場単位の公表のため、本社とは別の拠点の事案や、同名の別会社の可能性もあります。所在地をご確認ください";

export const DISCLAIMER_NOTE =
  "判定は公開データの数値を一定の基準で機械的に当てはめた結果で、企業の良し悪しを評価するものではありません";

export const OK_ONLY_EMPTY_HINT =
  "データが足りず判定できない項目がある会社は「一部クリア」になります。チェックを外すと表示されます";

export const UNCOVERED_ITEMS_NOTE =
  "年間休日・残業時間・有給取得率は公的な一括データが無いため判定に含めていません。各社の採用ページでご確認ください";

export const HOLDING_COMPANY_NOTE =
  "平均年収・平均年齢・勤続年数は本社（提出会社）の社員の数値です。グループ会社の実態とは異なる場合があります";

/** 連結従業員数が単体の何倍以上なら持株会社の注記を出すか */
export const HOLDING_COMPANY_RATIO = 3;
