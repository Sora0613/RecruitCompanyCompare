/** BATCH_LIMIT（動作確認用の会社数）。未設定・空は null。整数>0 以外は例外 */
export function parseBatchLimit(raw: string | undefined): number | null {
  if (raw === undefined || raw === "") return null;
  if (!/^[1-9]\d*$/.test(raw)) throw new Error(`BATCH_LIMIT は1以上の整数で指定してください（指定値: ${JSON.stringify(raw)}）`);
  const n = Number(raw);
  if (!Number.isSafeInteger(n)) throw new Error(`BATCH_LIMIT が大きすぎます（指定値: ${raw}）`);
  return n;
}
