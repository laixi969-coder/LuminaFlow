export class BillingInputError extends Error {}

// The operations formats contain one record per line. Quoted identifiers may contain commas or doubled quotes.
export function parseCsv(input: unknown, columns: readonly string[]) {
  if (typeof input !== "string") throw new BillingInputError("请上传 UTF-8 CSV 文件。");
  const lines = input
    .replace(/^\uFEFF/, "")
    .trim()
    .split(/\r?\n/);
  if (lines.shift() !== columns.join(",") || !lines.length || lines.length > 10000)
    throw new BillingInputError("需要标准 CSV 表头及 1 至 10000 行记录。");
  return lines.map((line, index) => {
    const cells: string[] = [];
    const field = /(?:"((?:[^"]|"")*)"|([^",]*))(,|$)/y;
    let pos = 0;
    while (true) {
      field.lastIndex = pos;
      const match = field.exec(line);
      if (!match) throw new BillingInputError("第 " + (index + 2) + " 行 CSV 格式无效。");
      cells.push(match[1] === undefined ? match[2] : match[1].replace(/""/g, '"'));
      if (!match[3]) break;
      pos = field.lastIndex;
    }
    if (cells.length !== columns.length) throw new BillingInputError("第 " + (index + 2) + " 行列数不符。");
    return cells;
  });
}
