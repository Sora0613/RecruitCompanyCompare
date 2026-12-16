# 就活チェッカー 仕様書

上場企業について「応募して良いか」を公開データの数値だけで判定する、サーバーなしの PWA。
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
| 会社一覧・証券コード・法人番号・業種・読み | EDINET コードリスト（上場区分が「上場」の会社のみ） |
| 従業員数・平均年齢・平均勤続年数・平均年間給与・純利益推移・GC注記 | EDINET API v2 の有価証券報告書（docTypeCode=120）、直近のもの |
| 月平均所定外労働時間・有給取得率 | gBizINFO API 職場情報（法人番号で照合） |
| 法令違反の公表事案 | 厚労省「労働基準関係法令違反に係る公表事案」最新PDF（会社名＋所在地で照合） |

## 判定ルール（src/core）

### 基準値（パーセンタイル）
- 基準値は `Dataset.companies` 全体（上場企業全体）の分布から計算する。null の会社は除外して計算する。
- 厳しさと分位点の対応：
  - 高いほど良い項目（平均年収・平均勤続年数・有給取得率）：`loose`=40パーセンタイル以上、`normal`=50（中央値）以上、`strict`=60以上
  - 低いほど良い項目（残業時間）：`loose`=60パーセンタイル以下、`normal`=50以下、`strict`=40以下
- パーセンタイルは線形補間（Excel の PERCENTILE.INC 相当）。

### 判定項目（5つ）
| key | pass 条件 | nodata |
|---|---|---|
| `salary` | 平均年間給与 ≥ 基準 | 値が null |
| `holiday` | 残業時間 ≤ 基準 **かつ** 有給取得率 ≥ 基準（片方しか値がなければその片方だけで判定） | 両方 null |
| `stability` | 直近3期の純利益のうち赤字（<0）が2期未満 | 直近3期のうち値があるのが2期未満 |
| `tenure` | 平均勤続年数 ≥ 基準 | 値が null |
| `violation` | 公表事案が0件 | （常に判定可能。nodata にしない） |

### 「変な会社」フラグ（RedFlag）— 固定値（定数として1か所にまとめる）
- `consecutiveLosses`：直近3期のうち2期以上が赤字
- `goingConcern`：GC注記あり
- `tooSmall`：従業員数 < 100
- `highTurnoverSign`：平均年齢 < 30 **かつ** 平均勤続年数 < 3

### 総合判定（Verdict）
- `caution`（⛔ 要注意）：公表事案が1件以上、または RedFlag が1つ以上
- `ok`（✅ 応募OK）：上記に当たらず、5項目すべて pass
- `conditional`（🟡 条件つきでOK）：それ以外（fail または nodata がある）

### 業種内順位
- 同じ `industry` の会社の中で上位何%か（`industryTopPercent`）。同業種で値のある会社が5社未満なら null。
- 低いほど良い項目は向きを反転して計算する。

### 一覧の並び順スコア
- `score = passedCount * 1000 + （値のある項目の業種内順位の良さの平均: 0〜100）`。`caution` は `score - 100000`。

### 検索
- 正規化：NFKC → 「株式会社」「(株)」「（株）」「㈱」「有限会社」を除去 → 空白除去 → カタカナをひらがなに → 英字を小文字化。
- 照合：正規化した入力が、正規化した社名または読みに**部分一致**。入力が数字のみなら証券コードの前方一致。
- 並び：前方一致 > 部分一致、同順位は社名の短い順。最大20件。

## 画面（src/app）

- タブ2つ：「会社をさがす」（検索→判定）／「条件に合う会社」（一覧、業種・都道府県で絞り込み、score 順）
- 判定画面：社名・業種 → 総合判定（大きく）→ 5項目（✅/❌/― と実数値・基準値・業種内上位%）→ 「変な会社」該当理由 → 公表事案（事実のみ：「厚労省の公表事案に掲載あり（YYYY年M月公表）」）→ 出典と時点
- 設定：項目ごとに「ゆるめ／ふつう／きびしめ」をタップ。localStorage に保存。
- 常時表示：「公開データに基づく参考情報です。最終判断はご自身で」。`isMock` が true なら「サンプルデータ（架空の会社）」バナー。
- 用語は普段の言葉（平均年収・残業・平均勤続年数）。スマホ幅（360px）で崩れない。大きめの文字とタップ領域。
- PWA（ホーム画面に追加可能、オフラインでも前回データで動く）。

## 運用
- `.github/workflows/update-data.yml`：週1回＋手動実行。バッチ失敗時、または会社数が前回の80%未満なら、データを更新しない。
- `.github/workflows/deploy.yml`：main への push で build して GitHub Pages に配信。

## src/core の公開API（`src/core/index.ts` から export）

```ts
export const DEFAULT_SETTINGS: UserSettings; // すべて "normal"
export function normalizeForSearch(s: string): string;
export function searchCompanies(companies: Company[], query: string, limit?: number): Company[];
export interface JudgeContext { /* 基準値・業種別分布を事前計算したもの */ }
export function createJudgeContext(companies: Company[], settings: UserSettings): JudgeContext;
export function judgeCompany(company: Company, ctx: JudgeContext): Judgment;
export const CRITERION_LABELS: Record<CriterionKey, string>; // 給与・休み・安定・定着・法令違反
export const RED_FLAG_LABELS: Record<RedFlag, string>;      // 画面に出す説明文
export const VERDICT_LABELS: Record<Verdict, string>;       // ✅ 応募OK など
```
