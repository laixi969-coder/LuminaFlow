const formats: Record<string, [number, number]> = {
  "9:16": [720, 1280],
  "16:9": [1280, 720],
  "3:4": [720, 960],
  "1:1": [900, 900],
  "4:3": [960, 720],
};

export function timelineDimensions(ratio: string, fullHD = false): [number, number] | undefined {
  const base = formats[ratio];
  if (!Array.isArray(base)) return;
  if (!fullHD) return base;
  const scale = 1080 / Math.min(...base);
  return [base[0] * scale, base[1] * scale];
}

export function filmDimensions(ratio: string, width?: number, height?: number): [number, number] {
  const base = timelineDimensions(ratio);
  if (!base) throw Error("不支持此短片画幅");
  if (width === undefined && height === undefined) return base;
  if (
    !width ||
    !height ||
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width % 2 ||
    height % 2 ||
    Math.min(width, height) < 240 ||
    Math.max(width, height) > 1920 ||
    width * base[1] !== height * base[0]
  )
    throw Error("短片像素须匹配画幅，宽高为 240 至 1920 的偶数");
  return [width, height];
}

export function filmSpec(text: string) {
  const dimensions = [...text.matchAll(/(\d{3,5})[×x*](\d{3,5})/gi)];
  const shorthand = [...text.matchAll(/(\d{3,4})p/gi)];
  const unique = (list: string[]) => new Set(list).size;
  if (unique(dimensions.map((m) => m[1] + "×" + m[2])) > 1 || unique(shorthand.map((m) => m[1])) > 1)
    throw Error("请为一条短片指定一个输出尺寸");
  const pixels = dimensions[0];
  const short = Number(shorthand[0]?.[1]);
  if ((shorthand.length && ![720, 1080].includes(short)) || /(?:^|[^0-9])[248]k/i.test(text))
    throw Error("短片暂支持 720p、1080p 或长边不超过 1920 的指定像素");
  const width = Number(pixels?.[1]),
    height = Number(pixels?.[2]);
  const ratios = [...text.matchAll(/\d+:\d+/g)].map((m) => m[0]);
  if (pixels) {
    const fromPixels = Object.keys(formats).find(
      (key) => width * formats[key][1] === height * formats[key][0],
    );
    if (!fromPixels) throw Error("指定像素不符合可交付的短片画幅");
    ratios.push(fromPixels);
  }
  const landscape = /横屏|横版|宽屏|横向/.test(text);
  const portrait = /竖屏|竖版|竖向/.test(text);
  const ratio = ratios[0] || (landscape ? "16:9" : /方形|方版/.test(text) ? "1:1" : "9:16");
  const [w, h] = filmDimensions(ratio);
  if (
    unique(ratios) > 1 ||
    (landscape && w <= h) ||
    (portrait && w >= h) ||
    (pixels && short && Math.min(width, height) !== short)
  )
    throw Error("短片画幅、方向或像素要求冲突，请核对后制作");
  if (!pixels && !short) return { ratio };
  const scale = short / Math.min(w, h);
  const [x, y] = filmDimensions(ratio, pixels ? width : w * scale, pixels ? height : h * scale);
  return { ratio, width: x, height: y };
}
