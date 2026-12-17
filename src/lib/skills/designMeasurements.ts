// Only derive numbers from unambiguous, explicitly specified dimensions.
// Repeated values are common when a canvas also includes its upstream brief.
function value(text: string, pattern: RegExp) {
  const values = new Set([...text.matchAll(pattern)].map((m) => Number(m[1])));
  if (values.size === 1) return [...values][0];
}

const rounded = (n: number) => Number(n.toFixed(3));

export function designMeasurements(id: string, input: string) {
  if (id !== "layout-grid" && id !== "cjk-typesetting") return "";
  const text = input.replace(/[ \t：:＝=]/g, "");
  const width = value(
    text,
    /(?:卡片?|海报|容器|画布|页面|总|网页|版面)宽(?:度)?(?:为)?(\d+(?:\.\d+)?)/g,
  );
  const margin = value(
    text,
    /(?:左右|两侧|两边)(?:内边距|边距|留白)?(?:各|均为|为)?(\d+(?:\.\d+)?)/g,
  );
  const gap = value(text, /(?:列间距|列沟|沟宽|栏间距)(?:为)?(\d+(?:\.\d+)?)/g);
  if (
    !width ||
    margin === undefined ||
    gap === undefined ||
    /[%％]|\d(?:rem|em|vw|pt|mm)/i.test(text)
  )
    return "";
  if (id === "cjk-typesetting") {
    const price = value(
      text,
      /价格(?:区)?(?:预留|留|宽度?|占)(\d+(?:\.\d+)?)/g,
    );
    if (price === undefined) return "";
    const available = rounded(width - 2 * margin - price - gap);
    if (available <= 0)
      return "当前边距、价格区和间距已占满整行，改用上下两行。";
    const lines = [
      `标题可用宽 = ${width} − 2×${margin} − ${price} − ${gap} = ${available} px`,
    ];
    const size = value(text, /标题(?:字号|字级)?(?:为)?(\d+(?:\.\d+)?)px/gi);
    const title = input.match(
      /(?:标题|品名|原文)\s*[：:]?\s*[“「"]([\p{Script=Han}]{1,80})[”」"]/u,
    )?.[1];
    if (title && size) {
      const count = [...title].length;
      lines.push(
        `「${title}」${count} 字，估宽 ${count}×${size} = ${rounded(count * size)} px，需用目标字体复核。`,
      );
    }
    return lines.join("\n");
  }

  const cols = value(text, /(?<![跨\d.])(\d+)(?:列|栏)(?!沟|间距)/g);
  if (!cols || cols > 100) return "";
  const inner = width - 2 * margin - (cols - 1) * gap;
  if (inner <= 0) return "边距和列沟已经占满画布，请减少列数或间距。";
  const unit = inner / cols;
  const result = [
    `单列宽 = (${width} − 2×${margin} − ${cols - 1}×${gap}) ÷ ${cols} ≈ ${rounded(unit)} px`,
    `总宽反算 = 2×${margin} + ${inner} + ${cols - 1}×${gap} = ${width} px`,
  ];
  const digits = "零一二三四五六七八九十";
  for (const m of text.matchAll(/跨(\d+|[一二三四五六七八九十])[列栏]/g)) {
    const n = Number(m[1]) || digits.indexOf(m[1]);
    if (n >= 1 && n <= cols)
      result.push(
        `跨${n}列含${n - 1}道列沟，宽 ${rounded(n * unit + (n - 1) * gap)} px`,
      );
  }
  return [...new Set(result)].join("\n");
}

// A layout brief can contain both a grid and a separate title/price row.
// Keep the same ambiguity and unit checks as the two dedicated skills.
export function layoutMeasurements(brief: string) {
  return ["layout-grid", "cjk-typesetting"]
    .map(id => designMeasurements(id, brief))
    .filter(Boolean)
    .join("\n");
}
