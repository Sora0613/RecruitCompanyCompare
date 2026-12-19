# 就活チェッカー 仕様書

上場企業の公開データの数値が、利用者が選んだ基準に当てはまるかを確認できる、サーバーなしの PWA。
AI は使わない。友人（Windows / スマホ、タイピングが苦手）が URL を開くだけで使える。

## 全体構成

```
GitHub Actions (週1) ── batch/ ──> public/data/companies.json ──> GitHub Pages
                                                                     │
                                         ブラウザ（src/app） ← src/core（判定ロジック）
```

- 検索・判定・設定はすべてブラウザ内で完結する。検索内容や設定（localStorage）は端末の外に出さない。
- API キー（EDINET / gBizINFO）は GitHub Secrets に置き、バッチだけが使う。

## ディレクトリ

| パス | 内容 |
|---|---|
| `src/core/` | 型定義・正規化・検索・基準値計算・判定。**純粋関数のみ**（DOM/Node API 不使用）。バッチと画面で共有 |
| `src/app/` | React の画面 |
| `batch/` | データ収集（Node, tsx で実行） |
| `batch/mock/` | 仮データ生成 |
| `public/data/companies.json` | 配信データ（`Dataset` 型） |

## データ源

| 項目 | 取得元 |
|---|---|
| 会社一覧・証券コード・法人番号・業種・読み・所在地 | EDINET コードリスト（上場区分が「上場」・内国法人のみ）。証券コードは5桁かつ末尾0のときだけ先頭4桁にする |
| 従業員数（提出会社単体）・連結従業員数・平均年齢・平均勤続年数・平均年間給与・純利益推移・GC注記・男性育休取得率 | EDINET API v2 の有価証券報告書（docTypeCode=120）CSV、会社ごとに直近のもの。有報が収集期間内に1件もない会社（新規上場・株式移転の持株会社など）だけ、有価証券届出書（docTypeCode=030）の最新で代替し、`sources.edinet.docType` を `registrationStatement` にする |
| 都道府県 | コードリストの所在地に含まれていればそれ、なければ gBizINFO の基本情報（`/v2/hojin/{法人番号}`）の `location`（本社所在地）で補完。**gBizINFO の用途はこれのみ** |
| 法令違反の公表事案 | 厚生労働省「労働基準関係法令違反に係る公表事案」最新PDF |

### 抽出ルール（有価証券報告書）
- 平均年齢・平均勤続年数：`AverageAge…Years…` に `AverageAge…Months…`（勤続は `AverageLengthOfService…`）があれば `Years + Months/12`（丸めない）。Months がなければ Years のみ。
- GC注記：財務諸表の「継続企業の前提に関する注記」（`Notes…GoingConcern…FinancialStatementsTextBlock`、連結・個別）が**存在して中身が空でない**ときだけ true。事業等のリスク欄のテキストは誤検出が多いため使わない。要素が無ければ false、有報が取れていなければ null。
  - 判定は注記ブロックごとに行い、どれか1つでも true なら true。HTMLタグ除去・NFKC正規化・空白除去のあと、先頭の見出し（`(…)`・`（…）`・`【…】`・`[…]`）を繰り返し除く。残りが空または「該当事項」で始まれば false。「重要な疑義」または「重要な不確実性」を含み、かつその語を含む文（「。」区切り）に否定表現（存在しておりません／存在しません／ありません／認められません／生じておりません／該当しません）が無いときだけ true。判断できない文面は false（誤って不利な表示をしないため）。
- 平均年間給与：1,000,000円以上50,000,000円以下の範囲外は単位誤り等とみなして null（`SALARY_MIN_YEN`／`SALARY_MAX_YEN`）。
- 男性育休取得率の外れ値：0%以上500%以下の範囲外は null（`LEAVE_RATE_MIN_PERCENT`／`LEAVE_RATE_MAX_PERCENT`）。

- 連結従業員数：`NumberOfEmployees` の `CurrentYearInstant`（連結）。単体（`CurrentYearInstant_NonConsolidatedMember`）も存在するときだけ連結とみなし、連結を作成しない会社は null。持株会社は提出会社単体の従業員数が少ないため、規模の判定は連結を優先する。
- 男性育休取得率（提出会社の指標、0〜100の%）：要素 `<労働者区分><算出方法>RatioOfMaleEmployeesTakingChildcareLeaveMetricsOfReportingCompany`、コンテキスト `CurrentYearInstant_NonConsolidatedMember`（なければ `CurrentYearInstant`）、単位は比率（`pure`、0.888 = 88.8%）で、100倍して%にする（100%超も切らない）。複数の版があるため優先順位を固定：労働者区分は全労働者 → 正規雇用（非正規雇用は使わない）を先に見て、その中で算出方法は女性活躍推進法 → 育介法施行規則71条の6第1号 → 同第2号の順に最初に値があるもの。連結子会社の指標は使わない。開示がなければ null。出典：タクソノミ要素一覧 1e_ElementList.xlsx、サンプルインスタンス jpcrp030000-asr。
- 男性育休取得率の拡張要素フォールバック：標準要素が取れないときだけ、提出会社独自の拡張要素（ローカル名が `…RatioOfMaleEmployeesTakingChildcareLeaveMetricsOfReportingCompany` で終わり、コンテキストが `CurrentYearInstant_NonConsolidatedMember` か `CurrentYearInstant`）を見る。名前の先頭が `AllEmployees` → `RegularEmployees` の順（算出方法は標準と同じ優先順で、算出方法なしの名前は最後）。`WomenS`／`Womens` の表記ゆれは同一視。職種別・雇用区分別（CareerTrack・Technical・Managers・PartTime など）しかない会社、連結子会社の指標（`…MetricsOfConsolidatedSubsidiaries`）、`Row〇Member` のコンテキストは使わず null。範囲チェックは同じ。
- 有価証券届出書（jpcrp020000-srs）：CSV は ZIP 内のファイル名 `jpcrp020000-srs` を選ぶ（有報は `jpcrp030000-asr`、監査報告書 `jpaud` は除外）。書類一覧には対象期間がないため `periodEnd` には提出日を入れる。最新期は `Prior1Year…`（`CurrentYear` が無い）として読み、純利益は Prior5〜Prior1 の5期。継続企業の前提の判定は行わず null。主要項目（従業員数・平均年齢・勤続・給与・純利益）が1つも取れない届出書は採用しない。出典：書類種別コード表（API仕様書 ESE140206）、サンプルインスタンス 1h-1_Sample.zip のファイル名・要素。
- 残業時間・年間休日・有給取得率は扱わない：公的な一括データに信頼できる出所がない（gBizINFO の職場情報は2026-12時点で残業時間が全社で空、有給取得率の項目自体がない）。代わりに平均勤続年数（休みやすさと相関しやすい）と男性育休取得率で働き方を見る。

### 公表事案の照合ルール
- 事案名の社名と会社名を `batch/normalize.ts` で正規化（NFKC・法人格除去・前後の空白除去・社名内部の空白は1つに畳む）して比較する。**大文字小文字は区別する**。
- 同名の別会社の可能性が残るものは紐づけない（見逃し側に倒す）。一致条件は次のどちらか。
  1. 正規化した社名が完全一致し、かつ事案の所在地の都道府県が会社の本社都道府県（`Company.prefecture`）と一致
  2. 事案名が「会社名＋区切り（空白・法人格の直後など）＋事業場名」の形で、事業場名が `工場|支店|営業所|事業所|事業場|作業所|出張所|センター|製作所|製造所|研究所|倉庫|店` のいずれかで終わる（本社と別県でも可。例「クニミネ工業（株） 小名浜工場」）
- 会社名（正規化後）が3文字以下の会社は 2. を使わない。本社都道府県が不明（null）の会社は 2. のみ。
- `Violation.location` に事業場所在地（PDF記載のまま）を入れる。

## 判定ルール（src/core）

### 基準値（パーセンタイル）
- 基準値は `Dataset.companies` 全体（上場企業全体）の分布から計算する。null の会社は除外して計算する。
- 厳しさと分位点の対応：
  - すべて高いほど良い項目（平均年収・平均勤続年数・男性育休取得率）：`loose`=40パーセンタイル以上、`normal`=50（中央値）以上、`strict`=60以上
  - 厳しさ設定は `salary` と `workstyle` の2つ。`workstyle` の厳しさは勤続年数と育休取得率の両方の基準に共通で使う。
- パーセンタイルは線形補間（Excel の PERCENTILE.INC 相当）。

### 判定項目（4つ）
| key | ラベル | pass 条件 | nodata |
|---|---|---|---|
| `salary` | 平均年収 | 平均年間給与 ≥ 基準 | 値が null |
| `stability` | 純損益 | 直近3期の純利益のうち当期純損失（<0）が2期未満（厳しさ設定なし・固定判定） | 直近3期のうち値があるのが2期未満 |
| `workstyle` | 勤続・育休 | 平均勤続年数 ≥ 基準 **かつ** 男性育休取得率 ≥ 基準 | 平均勤続年数が null（育休だけでは判定しない） |
| `violation` | 公表事案 | 公表事案が0件 | （常に判定可能。nodata にしない） |

- `workstyle` の育休：会社の男性育休取得率が null なら**勤続年数だけで判定**する（データが無いことで落とさない）。全社が null で基準が出せない場合も同様に勤続年数のみ。
- `workstyle` の表示：valueText は「平均勤続年数 14.2年・男性育休取得率 65%」（育休 null なら勤続のみ）、thresholdText も同形式（「基準 平均勤続年数 5.5年以上・男性育休取得率 55%以上」）。
- 残業時間・年間休日・有給取得率は公的な一括データに無いため扱わない（gBizINFO の残業時間は全社で空だった）。

### 確認しておきたい点（RedFlag）— 公開データに一定の条件を機械的に当てはめたもの。企業の評価ではない（定数として1か所にまとめる）
- `consecutiveLosses`：直近3期のうち2期以上が当期純損失
- `goingConcern`：GC注記あり
- `tooSmall`：`consolidatedEmployees ?? employees`（連結従業員数を優先、無ければ単体）< 100。どちらも null なら対象外
- `highTurnoverSign`：平均年齢 < 30 **かつ** 平均勤続年数 < 3

### 総合判定（Verdict）
- `caution`（確認事項あり）：公表事案が1件以上、または RedFlag が1つ以上
- `ok`（条件クリア）：上記に当たらず、4項目すべて pass
- `conditional`（一部クリア）：それ以外（fail または nodata がある）

### 業種内順位
- 同じ `industry` の会社の中で上位何%か（`industryTopPercent`）。`(better + 1) / n × 100`（better = 同業種で自社より良い値の会社数、n = 同業種で値のある会社数。同値は「より良い」に数えない）。同業種で値のある会社が5社未満なら null。
- `workstyle` の順位は平均勤続年数の業種内順位（育休は含めない。結果表示とスコアで共通）。
- 実装は業種×指標の値をソート済みで持ち、二分探索で better を求める。

### 一覧の並び順スコア
- `score = passedCount * 1000 + avg(100 - 業種内上位%)`。平均の対象は salary・workstyle（勤続）のうち順位が出せる（null でない）項目で、丸め前の値を使う。順位が1つも出せなければ平均は 0。
- `caution` は `score - 100000`。

### 検索
- 正規化：NFKC → 法人格（株式会社・(株)・有限会社・(有)・合同会社・(合)。㈱ や全角括弧は NFKC で変換済み）を除去 → 空白除去 → カタカナをひらがなに → 英字を小文字化。
- 照合：正規化した入力が、正規化した社名または読みに**部分一致**。入力が数字のみなら証券コードの前方一致。
- 並び：前方一致 > 部分一致、同順位は社名の短い順。最大20件。

## 画面（src/app）

- **絵文字は使わない**。アイコンは lucide-react。総合判定は色＋アイコン＋文字の3点で示す（条件クリア=CircleCheck／一部クリア=TriangleAlert／確認事項あり=OctagonAlert。文言は `VERDICT_LABELS` をそのまま使う）。項目（4つ）は 平均年収=Wallet・純損益=Building2・勤続・育休=Users・公表事案=Scale、結果は 基準内=Check・基準外=X・データなし=Minus。装飾アイコンは aria-hidden。
- **URLハッシュで画面を切り替える**（GitHub Pages 対応。ブラウザの「戻る」が効く）：`#/`（会社をさがす）／`#/list`（条件に合う会社）／`#/company/<edinetCode>`（判定画面）／`#/settings`。遷移は `location.hash` の変更で履歴に積む。「もどる」は `history.back()`、アプリ内の遷移履歴がない直リンクではトップへ。存在しない会社コードは「見つかりませんでした」＋トップへのリンク。
- 一覧の絞り込み（業種・都道府県・すべての項目が基準内の会社のみ）は `#/list?industry=…&prefecture=…&ok=0`（既定値は省略）に載せ、変更は履歴を積まない（replace）。判定画面から戻っても保持される。検索語は App の状態で保持。
- 会社をさがす：社名・読み・証券コードで検索（入力は `useDeferredValue`、索引は一度だけ作成）。
- 条件に合う会社：全社の判定を一度だけ計算し、絞り込み後に score 順。最初の50件＋「もっと見る」（50件ずつ追加）。「すべての項目が基準内の会社だけ表示」で0件のときは「データが無い項目がある会社は「一部クリア」になります。チェックを外すと表示されます」と案内。行をタップすると判定画面（検索結果と共通の `CompanyRow`）。
- 判定画面：社名（業種・都道府県。空なら括弧なし）→ 総合判定（大きな文字とアイコン、左ボーダーと淡い背景）→ 4項目（平均年収・純損益・勤続・育休・公表事案）を表のような行（アイコン｜項目名｜実数値｜基準内/基準外/データなし、基準と業種内上位%は補足行）→ 補足（常時）「年間休日・残業時間・有給取得率は公的な一括データが無いため、確認項目に含めていません。各社の採用ページでご確認ください」。持株会社の注記（`consolidatedEmployees` が `employees` の3倍以上のとき）「平均年収・平均年齢・勤続年数は本社（提出会社）の社員の数値です。グループ会社の実態とは異なる場合があります」→ 「確認しておきたい点（公開データより）」（`RED_FLAG_LABELS`） → 公表事案（新しい順。事実のみ：「厚生労働省「労働基準関係法令違反に係る公表事案」に掲載あり（YYYY年M月公表・○○労働局）」、違反法条、概要、所在地があれば「所在地：…」）と注記「内容は公表資料の記載を転記したものです。公表期間（公表日から概ね1年）を過ぎた事案は含みません。」「社名が一致し、所在地が本社と同じ都道府県であるか、事業場名から当社の拠点と確認できる事案のみ表示しています。そのため、該当する事案がすべて表示されているとは限りません。」→ 出典と時点（短い注意書き「表示は、あなたが選んだ基準に公開データの数値が当てはまるかを機械的に確認したものです。企業の評価・推奨・批判ではありません。」は総合結果のすぐ下と一覧画面の件数表示の上に常時表示）。基本情報に従業員数（連結があれば「従業員 7,341人（グループ全体）」、無ければ単体「従業員 1,000人」、どちらも無ければ非表示）。
- 設定：項目（`ADJUSTABLE_CRITERIA`）ごとに「ゆるめ／ふつう／きびしめ」をタップ。localStorage に保存。古いキーや不正値は無視して読む。
- 日付表示：ISO日時（`generatedAt` など）は JST の日付、`YYYY-MM-DD` はそのまま年月日。
- データ取得は `useDataset()`。`companies` が配列でなければ読み込み失敗として表示。出典URLは `src/app/constants.ts`。
- 常時表示：「公開データに基づく参考情報です。最終判断はご自身で」、データ作成日、折りたたみ「このアプリについて」（非営利の個人作成・各機関と無関係・正確性の非保証・基準値の自動計算・免責・出典）。`isMock` が true なら「サンプルデータ（架空の会社）」バナー。
- デザイン：ニュートラルな背景＋アクセント1色（深い青緑）、判定色は彩度を抑えた緑・黄・赤。グラデーション・影・大きな角丸は使わない。基準文字17px、タップ領域44px以上、360px幅で横スクロールなし、PCは最大幅720px中央寄せ。
- CSP：`index.html` に meta で設定（`script-src 'self'` など）。PWA の登録スクリプトは外部ファイル（`injectRegister: "script"`）。開発サーバーでは CSP を外す。
- PWA（ホーム画面に追加可能、オフラインでも前回データで動く）。

## 運用
- `.github/workflows/update-data.yml`：週1回＋手動実行。2ジョブ構成。
  - `collect`（`contents: read`、シークレット使用、`npm ci --ignore-scripts`）：`npm run batch` → `npx vitest run` → `companies.json` を artifact で渡す。
  - `commit`（シークレットなし、`contents: write` と `actions: write`）：artifact を受け取ってコミットし、deploy を起動する。
- `.github/workflows/deploy.yml`：main への push で build して GitHub Pages に配信。

### バッチの動作
- EDINET 系・gBizINFO・厚生労働省は別ホストなので並行実行。各ホスト内は同時実行数3、同一ホストへの最小間隔300ms。
- HTTP：1リクエスト60秒でタイムアウト。429/5xx（EDINET は HTTP 200 の本文に出る `StatusCode` / `metadata.status` の 429・5xx も）は指数バックオフで再試行。401 は即失敗。リダイレクトは同一ホストのみ追従。
- 書類一覧は約460日分（JST 基準の平日）を取得。失敗した日はまとめて再試行し、**1日でも残れば失敗**（データを更新しない）。
- 有報CSVの抽出結果は `batch/.cache/edinet/<docID>.json` に保存して再利用（docID は不変）。CI では `actions/cache` で保存・復元する。抽出ロジックを変えたら `FACTS_CACHE_VERSION` を上げる。
- ZIP は `.csv` のみ展開（上限200MB）。厚生労働省PDFのリンクは `https` かつ `mhlw.go.jp` ホストのみ許可、PDF は100MBまで。
- `generatedAt` は JST（+09:00）の ISO 文字列。
- 環境変数：`EDINET_API_KEY`（必須）、`GBIZINFO_API_TOKEN`（未設定なら gBizINFO＝都道府県の補完をスキップ）、`BATCH_LIMIT`（動作確認用に会社数を絞る。1以上の整数以外は失敗。指定時は書き込まない）。

### 安全装置（`batch/guard.ts`）
次のいずれかに当たると `companies.json` を書き換えずに失敗する（サンプルデータが前回の場合は前回なし扱い）。
- 会社数が0、または前回の80%未満
- 有報から値を取れた会社が全体の50%未満
- 前回比で、(a) 有報の値がある会社数、(b) 男性育休取得率が非 null の会社数、(c) 公表事案の総数 のいずれかが70%未満に急減（前回データが無い初回は会社数とカバレッジのチェックのみ）
- 公表事案PDFから事案を1件も取り出せない

## src/core の公開API（`src/core/index.ts` から export）

```ts
export const DEFAULT_SETTINGS: UserSettings; // すべて "normal"（salary / workstyle。stability・violation に厳しさ設定はない）
export type AdjustableKey = keyof UserSettings["strictness"]; // "salary" | "workstyle"
export const ADJUSTABLE_CRITERIA: readonly AdjustableKey[]; // 厳しさを調整できる項目（設定画面用）
export const CORPORATE_FORMS: readonly string[]; // 除去対象の法人格（NFKC 後の形）
export function normalizeForSearch(s: string): string;
export function createSearchIndex(companies: Company[]): SearchIndex; // 社名・読みの正規化を事前計算
export function searchIndex(index: SearchIndex, query: string, limit?: number): Company[];
export function searchCompanies(companies: Company[], query: string, limit?: number): Company[]; // 互換用（内部で index を作る）
export interface JudgeContext { /* 基準値・業種別分布を事前計算したもの */ }
export function createJudgeContext(companies: Company[], settings: UserSettings): JudgeContext;
export function judgeCompany(company: Company, ctx: JudgeContext): Judgment;
export const CRITERION_LABELS: Record<CriterionKey, string>; // 平均年収・純損益・勤続・育休・公表事案
export const RED_FLAG_LABELS: Record<RedFlag, string>;      // 画面に出す説明文
export const VERDICT_LABELS: Record<Verdict, string>;       // 条件クリア / 一部クリア / 確認事項あり（テキストのみ。アイコンは画面側）
```

## 表現の方針
- 画面・ドキュメント・PR などすべての文言は、誰に見られても角が立たない中立表現にする。企業を評価・断定する語（例：「変な」「ブラック」「怪しい」「危険」「要注意」）は使わず、公開データ上の事実（何がどう記載されているか）と、利用者が選んだ基準を満たすかだけを書く。
- 「あなたが選んだ基準に公開データの数値が当てはまるかを機械的に確認したもので、企業の評価・推奨・批判ではない」旨を画面に常時表示する。
