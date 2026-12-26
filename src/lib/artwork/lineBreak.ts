// Only add a line break. Keep the source copy (including spaces) recoverable
// from the editable title, even when the artwork is opened on another device.
export function balancedLines(text: string, measure: (s: string) => number): string[] {
  if (!Intl.Segmenter) return [text];
  const words = new Intl.Segmenter("zh", { granularity: "word" });
  // Scan the two kinds separately. A code starting with a number (5G-AX5000)
  // may also have a prefix that looks like a quantity.
  const locked = [
    ...text.matchAll(/[a-z\d]+(?:[-_./+][a-z\d]+)+(?:\s+(?:Pro|Max|Plus|Ultra)\b)?/gi),
    // A multipack is a single commercial specification, including prefix counts.
    ...text.matchAll(
      /(?:[\d０-９]+\s*(?:瓶|支|袋|包|罐|片|粒|盒)?\s*[×x*]\s*)?[\d０-９]+(?:[.．][\d０-９]+)?\s*(?:毫升|毫克|千克|公斤|市斤|斤|克|升|ml|kg|mg|g|l)\s*(?:[×x*]\s*[\d０-９]+(?:\s*(?:瓶|支|袋|包|罐|片|粒|盒))?)?/gi,
    ),
    ...text.matchAll(
      /(?:[¥￥$€£]\s*)?[\d０-９]+(?:[.,，．][\d０-９]+)*(?:\s*(?:毫升|千克|公斤|小时|分钟|元|折|克|升|瓶|袋|盒|件|天|秒|%|％|ml|kg|mg|cm|mm|g|l))?/gi,
    ),
  ];
  let best = [text],
    score = Infinity;
  for (const { index } of words.segment(text)) {
    if (!index || locked.some((m) => index > m.index && index < m.index + m[0].length)) continue;
    const a = text.slice(0, index),
      b = text.slice(index);
    if (/[(（「“《【\[¥￥$€£]\s*$/.test(a) || /^[\s,，。、？！：；…·,.!?;:）)」”》】\]%％]/.test(b)) continue;
    if ([...a.trim()].length < 2 || [...b.trim()].length < 2) continue;
    const x = measure(a),
      y = measure(b);
    // Prefer a natural pause when competing lines have similar widths.
    const cost = Math.max(x, y) * (/[，。？！、；,:;!?]\s*$/.test(a) ? 0.85 : 1);
    if (cost < score) {
      score = cost;
      best = [a, b];
    }
  }
  return best;
}
