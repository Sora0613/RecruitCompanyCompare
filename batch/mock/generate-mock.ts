/**
 * 画面確認用の仮データ（すべて架空の会社）を生成する。
 * 実行: `npm run mock:data` → public/data/companies.json に Dataset（isMock: true）を書き出す。
 * 乱数は固定シードなので、何度実行しても同じ内容になる。
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { Company, Dataset, Violation } from "../../src/core/types";

const SEED = 20261216;
const OUT_PATH = resolve(dirname(fileURLToPath(import.meta.url)), "../../public/data/companies.json");

/** mulberry32: 固定シードの簡単な PRNG（0 以上 1 未満を返す） */
function createRng(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rng = createRng(SEED);
const randInt = (min: number, max: number): number => min + Math.floor(rng() * (max - min + 1));
const randFloat = (min: number, max: number): number => Math.round((min + rng() * (max - min)) * 10) / 10;

/**
 * 役割（判定結果のバリエーションを作るためのラベル）
 * normal: ランダムな通常の会社
 * ok: 全項目良好（条件クリアになる想定）
 * nullMaleLeave / nullSalaryKana / nullWorkstyle: 一部の値が null
 * holding: 持株会社（単体80人・連結5,000人）
 * loss2 / loss3: 直近3期のうち2期 / 3期が赤字
 * gc: GC注記あり
 * small: 従業員100人未満
 * youngShort: 平均年齢30歳未満かつ平均勤続3年未満
 * violation1 / violation2: 公表事案あり（架空）
 */
type Role =
  | "normal"
  | "ok"
  | "nullMaleLeave"
  | "nullSalaryKana"
  | "nullWorkstyle"
  | "holding"
  | "loss2"
  | "loss3"
  | "gc"
  | "small"
  | "youngShort"
  | "violation1"
  | "violation2";

/** [社名の後ろ（「サンプル」と「株式会社」の間）, 読み（カタカナ）, 業種, 都道府県, 役割] */
type Row = [string, string, string, string, Role];

const ROWS: Row[] = [
  // 情報・通信業
  ["システムズ", "システムズ", "情報・通信業", "東京都", "ok"],
  ["テクノ", "テクノ", "情報・通信業", "大阪府", "normal"],
  ["ネットワークス", "ネットワークス", "情報・通信業", "福岡県", "loss2"],
  ["データ", "データ", "情報・通信業", "愛知県", "ok"],
  ["デジタル", "デジタル", "情報・通信業", "神奈川県", "normal"],
  ["ソフト", "ソフト", "情報・通信業", "北海道", "small"],
  ["クラウド", "クラウド", "情報・通信業", "東京都", "normal"],
  ["コミュニケーションズ", "コミュニケーションズ", "情報・通信業", "宮城県", "nullMaleLeave"],
  // 卸売業
  ["商事", "ショウジ", "卸売業", "大阪府", "ok"],
  ["物産", "ブッサン", "卸売業", "東京都", "normal"],
  ["流通", "リュウツウ", "卸売業", "愛知県", "normal"],
  ["貿易", "ボウエキ", "卸売業", "福岡県", "gc"],
  ["ロジスティクス", "ロジスティクス", "卸売業", "広島県", "normal"],
  ["フーズ", "フーズ", "卸売業", "東京都", "violation1"],
  ["食品", "ショクヒン", "卸売業", "大阪府", "normal"],
  ["建材", "ケンザイ", "卸売業", "神奈川県", "ok"],
  // 小売業
  ["ストア", "ストア", "小売業", "東京都", "normal"],
  ["マート", "マート", "小売業", "埼玉県", "ok"],
  ["百貨店", "ヒャッカテン", "小売業", "大阪府", "loss3"],
  ["ショップ", "ショップ", "小売業", "福岡県", "normal"],
  ["リテール", "リテール", "小売業", "愛知県", "normal"],
  ["ドラッグ", "ドラッグ", "小売業", "北海道", "normal"],
  ["フードマート", "フードマート", "小売業", "宮城県", "nullSalaryKana"],
  ["ホーム", "ホーム", "小売業", "広島県", "normal"],
  // 電気機器
  ["電機", "デンキ", "電気機器", "大阪府", "ok"],
  ["電子", "デンシ", "電気機器", "神奈川県", "normal"],
  ["精機", "セイキ", "電気機器", "愛知県", "normal"],
  ["製作所", "セイサクショ", "電気機器", "東京都", "normal"],
  ["エレクトロニクス", "エレクトロニクス", "電気機器", "福岡県", "normal"],
  ["テック", "テック", "電気機器", "北海道", "nullWorkstyle"],
  ["オプティクス", "オプティクス", "電気機器", "宮城県", "normal"],
  ["ダイナミクス", "ダイナミクス", "電気機器", "広島県", "small"],
  // サービス業
  ["サービス", "サービス", "サービス業", "東京都", "normal"],
  ["ビジネスサポート", "ビジネスサポート", "サービス業", "大阪府", "normal"],
  ["エージェンシー", "エージェンシー", "サービス業", "愛知県", "normal"],
  ["ケア", "ケア", "サービス業", "福岡県", "normal"],
  ["パートナーズ", "パートナーズ", "サービス業", "神奈川県", "ok"],
  ["スタッフィング", "スタッフィング", "サービス業", "大阪府", "violation2"],
  ["メンテナンス", "メンテナンス", "サービス業", "宮城県", "normal"],
  ["ヒューマン", "ヒューマン", "サービス業", "埼玉県", "youngShort"],
  // 銀行業
  ["銀行", "ギンコウ", "銀行業", "東京都", "ok"],
  ["フィナンシャル", "フィナンシャル", "銀行業", "大阪府", "normal"],
  ["ホールディングス", "ホールディングス", "銀行業", "愛知県", "holding"],
  ["信用", "シンヨウ", "銀行業", "福岡県", "normal"],
  ["リース", "リース", "銀行業", "北海道", "normal"],
  ["クレジット", "クレジット", "銀行業", "神奈川県", "loss2"],
  ["ファンド", "ファンド", "銀行業", "広島県", "normal"],
  ["キャピタル", "キャピタル", "銀行業", "宮城県", "normal"],
  // 化学
  ["化学工業", "カガクコウギョウ", "化学", "大阪府", "normal"],
  ["ケミカル", "ケミカル", "化学", "愛知県", "normal"],
  ["薬品", "ヤクヒン", "化学", "東京都", "ok"],
  ["材料", "ザイリョウ", "化学", "福岡県", "normal"],
  ["樹脂", "ジュシ", "化学", "北海道", "normal"],
  ["ファイン", "ファイン", "化学", "神奈川県", "normal"],
  // 建設業
  ["建設", "ケンセツ", "建設業", "東京都", "normal"],
  ["工務店", "コウムテン", "建設業", "埼玉県", "normal"],
  ["土木", "ドボク", "建設業", "宮城県", "normal"],
  ["組立", "クミタテ", "建設業", "広島県", "normal"],
  ["ハウジング", "ハウジング", "建設業", "福岡県", "normal"],
  ["ビルド", "ビルド", "建設業", "北海道", "normal"],
];

/** 純利益の推移（5期・古い→新しい）。全期黒字 */
function positiveHistory(): (number | null)[] {
  return Array.from({ length: 5 }, () => randInt(50, 50_000) * 1_000_000);
}

/** 通常の推移。古い方の2期だけ赤字になることがある（直近3期は黒字のまま） */
function randomHistory(): (number | null)[] {
  return Array.from({ length: 5 }, (_, k) => {
    const v = randInt(50, 50_000) * 1_000_000;
    return k < 2 && rng() < 0.2 ? -v / 4 : v;
  });
}

const negative = (): number => -randInt(1000, 15_000) * 1_000_000;
const positive = (): number => randInt(50, 50_000) * 1_000_000;

function applyRole(c: Company, role: Role): void {
  switch (role) {
    case "normal":
      return;
    case "ok":
      c.employees = randInt(1000, 20_000);
      c.consolidatedEmployees = null;
      c.averageAge = randFloat(30, 40);
      c.averageTenureYears = randFloat(14, 20);
      c.averageAnnualSalaryYen = randInt(1000, 1100) * 10_000;
      c.maleParentalLeaveRate = randFloat(60, 100);
      c.netIncomeHistory = positiveHistory();
      return;
    case "nullMaleLeave":
      c.maleParentalLeaveRate = null;
      return;
    case "nullSalaryKana": {
      c.averageAnnualSalaryYen = null;
      c.nameKana = null;
      const h = randomHistory();
      h[3] = null;
      c.netIncomeHistory = h;
      return;
    }
    case "nullWorkstyle":
      c.averageTenureYears = null;
      c.maleParentalLeaveRate = null;
      return;
    case "holding":
      c.employees = 80;
      c.consolidatedEmployees = 5000;
      c.averageAge = randFloat(38, 45);
      c.averageTenureYears = randFloat(10, 15);
      c.averageAnnualSalaryYen = randInt(900, 1100) * 10_000;
      c.maleParentalLeaveRate = randFloat(50, 90);
      c.netIncomeHistory = positiveHistory();
      return;
    case "loss2":
      c.netIncomeHistory = [positive(), positive(), negative(), positive(), negative()];
      return;
    case "loss3":
      c.netIncomeHistory = [positive(), positive(), negative(), negative(), negative()];
      return;
    case "gc":
      c.goingConcernNote = true;
      return;
    case "small":
      c.employees = randInt(50, 99);
      c.consolidatedEmployees = null;
      return;
    case "youngShort":
      c.averageAge = randFloat(26, 29.5);
      c.averageTenureYears = randFloat(1, 2.8);
      return;
    case "violation1": {
      const v: Violation[] = [
        {
          publishedDate: "2026-06-10",
          bureau: "東京労働局",
          law: "労働基準法第32条",
          summary: "（架空）時間外労働に関する違反の事例",
          location: "東京都千代田区（架空）",
        },
      ];
      c.violations = v;
      return;
    }
    case "violation2": {
      const v: Violation[] = [
        {
          publishedDate: "2026-03-18",
          bureau: "大阪労働局",
          law: "労働基準法第36条",
          summary: "（架空）36協定に関する違反の事例",
          location: "大阪府大阪市（架空）",
        },
        {
          publishedDate: "2026-09-02",
          bureau: "大阪労働局",
          law: "労働基準法第37条",
          summary: "（架空）割増賃金の未払いに関する違反の事例",
          location: "大阪府堺市（架空）",
        },
      ];
      c.violations = v;
      return;
    }
  }
}

function buildCompany(index: number, [word, kana, industry, prefecture, role]: Row): Company {
  const seq = index + 1;
  const employees = randInt(150, 20_000);
  const company: Company = {
    edinetCode: `X${String(seq).padStart(5, "0")}`,
    secCode: String(seq).padStart(4, "0"),
    corporateNumber: null,
    name: `サンプル${word}株式会社`,
    nameKana: `サンプル${kana}`,
    industry,
    prefecture,
    employees,
    consolidatedEmployees: rng() < 0.3 ? null : employees * randInt(1, 5),
    averageAge: randFloat(31, 46),
    averageTenureYears: randFloat(4, 20),
    averageAnnualSalaryYen: randInt(400, 1100) * 10_000,
    netIncomeHistory: randomHistory(),
    goingConcernNote: false,
    maleParentalLeaveRate: rng() < 0.2 ? null : randFloat(10, 100),
    violations: [],
    sources: {
      edinet: { docId: `SMOCK${String(seq).padStart(4, "0")}`, periodEnd: "2026-03-31" },
      gbiz: { fetchedAt: "2026-12-01" },
    },
  };
  applyRole(company, role);
  return company;
}

const dataset: Dataset = {
  generatedAt: "2026-12-16T00:00:00+09:00",
  mhlwAsOf: "2026-11-30",
  isMock: true,
  companies: ROWS.map((row, i) => buildCompany(i, row)),
};

mkdirSync(dirname(OUT_PATH), { recursive: true });
writeFileSync(OUT_PATH, `${JSON.stringify(dataset, null, 2)}\n`, "utf8");
console.log(`仮データを書き出しました: ${OUT_PATH}（${dataset.companies.length}社）`);
