// 日本時間（JST, +09:00）での日付・日時表現。
const JST_OFFSET_MS = 9 * 60 * 60 * 1000;

/** JST の壁時計を UTC フィールドに載せた Date（getUTC* で JST の年月日時が読める） */
export function toJstShifted(d: Date): Date {
  return new Date(d.getTime() + JST_OFFSET_MS);
}

/** "YYYY-MM-DDTHH:mm:ss+09:00" */
export function toJstIso(d: Date): string {
  return toJstShifted(d).toISOString().slice(0, 19) + "+09:00";
}

/** JST の "YYYY-MM-DD" */
export function jstDateString(d: Date): string {
  return toJstShifted(d).toISOString().slice(0, 10);
}
