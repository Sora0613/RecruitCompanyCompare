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

export const OK_ONLY_EMPTY_HINT =
  "データが足りず判定できない項目がある会社は「条件つきでOK」になります。チェックを外すと表示されます";
