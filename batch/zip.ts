import { unzipSync } from "fflate";

/** ZIP 内の CSV の展開サイズ上限（200MB） */
export const MAX_UNZIP_BYTES = 200 * 1024 * 1024;

/** ZIP から .csv だけを展開する。展開後サイズが上限を超える CSV があれば例外（それ以外のファイルは展開しない） */
export function unzipCsv(bytes: Uint8Array, maxBytes: number = MAX_UNZIP_BYTES): Record<string, Uint8Array> {
  return unzipSync(bytes, {
    filter(file) {
      if (!file.name.toLowerCase().endsWith(".csv")) return false;
      if (file.originalSize > maxBytes) throw new Error(`ZIP 内の ${file.name} が展開サイズの上限（${maxBytes} バイト）を超えています`);
      return true;
    },
  });
}
