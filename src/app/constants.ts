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
  "社名が一致し、所在地が本社と同じ都道府県であるか、事業場名から当社の拠点と確認できる事案のみ表示しています。そのため、該当する事案がすべて表示されているとは限りません。";

export const DISCLAIMER_NOTE =
  "表示は、あなたが選んだ基準に公開データの数値が当てはまるかを機械的に確認したものです。企業の評価・推奨・批判ではありません。";

export const FOOTER_NOTE = "公開データに基づく参考情報です。最終判断はご自身で";

export const ABOUT_TITLE = "このアプリについて";

export const ABOUT_ITEMS = [
  "本アプリは個人が非営利で作成したもので、金融庁・経済産業省・厚生労働省および掲載企業とは関係ありません。",
  "表示内容は各機関が公開するデータを自動で取得・加工したもので、正確性・最新性を保証するものではありません。最新・正確な情報は各社の公式発表をご確認ください。",
  "基準値は上場企業全体の数値の分布から自動で計算しており、選んだ設定によって結果が変わります。",
  "本アプリの情報の利用により生じたいかなる損害についても、作成者は責任を負いません。",
  "出典：EDINET（金融庁）、gBizINFO（経済産業省）、厚生労働省「労働基準関係法令違反に係る公表事案」",
] as const;

export const VIOLATION_SOURCE_NOTE =
  "内容は公表資料の記載を転記したものです。公表期間（公表日から概ね1年）を過ぎた事案は含みません。";

export const VIOLATION_ITEM_LABEL = "厚生労働省「労働基準関係法令違反に係る公表事案」に掲載あり";

export const OK_ONLY_EMPTY_HINT =
  "データが無い項目がある会社は「一部クリア」になります。チェックを外すと表示されます";

export const UNCOVERED_ITEMS_NOTE =
  "年間休日・残業時間・有給取得率は公的な一括データが無いため、確認項目に含めていません。各社の採用ページでご確認ください";

export const HOLDING_COMPANY_NOTE =
  "平均年収・平均年齢・勤続年数は本社（提出会社）の社員の数値です。グループ会社の実態とは異なる場合があります";

/** 連結従業員数が単体の何倍以上なら持株会社の注記を出すか */
export const HOLDING_COMPANY_RATIO = 3;
