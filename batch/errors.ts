/** catch した unknown からメッセージ文字列を取り出す */
export function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}
