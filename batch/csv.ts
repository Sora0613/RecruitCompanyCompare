// 区切り文字付きテキスト（EDINET コードリスト=カンマ、XBRL変換CSV=タブ）の最小パーサ。
// ダブルクォートで囲まれた値（"" は " のエスケープ・値内の改行を許可）に対応。

export function parseDelimited(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;
  let touched = false; // 現在の行に何か書かれたか

  const endCell = () => {
    row.push(cell);
    cell = "";
  };
  const endRow = () => {
    if (touched || row.length > 0) {
      endCell();
      if (!(row.length === 1 && row[0] === "")) rows.push(row);
    }
    row = [];
    touched = false;
  };

  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else inQuotes = false;
      } else cell += ch;
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
      touched = true;
    } else if (ch === delimiter) {
      endCell();
      touched = true;
    } else if (ch === "\r") {
      if (text[i + 1] === "\n") i++;
      endRow();
    } else if (ch === "\n") {
      endRow();
    } else {
      cell += ch;
      touched = true;
    }
  }
  endRow();
  return rows;
}
