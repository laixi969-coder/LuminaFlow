// Input is the delivered video decoded at 24 fps and sampled at 32 × 18 luminance pixels.
// Only raise review requests, never replace frames or automatically spend more media credits.
export function inspectEdit(pixels: Uint8Array, seconds: number[]) {
  const stride = 32 * 18;
  const stillSpan = 24 * 1.5 - 1;
  const noiseFloor = 0.3;
  const count = seconds.reduce((a, b) => a + b, 0) * 24;
  if (pixels.length !== count * stride) throw Error("合片解码帧数与计划不符，请检查镜头文件");
  let base = 0,
    last = 0,
    dark = 0;
  const warnings = new Set<string>();
  for (const [index, length] of seconds.entries()) {
    let still = 0;
    const label = "镜头 " + (index + 1);
    for (let f = base; f < base + length * 24; f++) {
      let sum = 0,
        delta = 0,
        next = 0;
      for (let j = f * stride; j < (f + 1) * stride; j++) {
        sum += pixels[j];
        if (f) delta += Math.abs(pixels[j] - pixels[j - stride]);
        if (f < count - 1) next += pixels[j + stride];
      }
      const avg = sum / stride;
      // Ignore compression noise. Pause only after 1.5s of near-identical pictures.
      still = f > base && delta / stride < noiseFloor ? still + 1 : 0;
      dark = avg <= 7 ? dark + 1 : 0;
      if (still >= stillSpan && !warnings.has(label + " 疑似定格")) {
        // A slow move can return to the same framing. Check the whole window, not just its ends.
        let moved = false;
        for (let back = stillSpan; back > 1 && !moved; back--) {
          let drift = 0;
          for (let j = f * stride; j < (f + 1) * stride; j++)
            drift += Math.abs(pixels[j] - pixels[j - back * stride]);
          moved = drift / stride >= noiseFloor;
        }
        if (!moved) warnings.add(label + " 疑似定格");
      }
      // A short black tail followed by a black head forms one visible gap across the edit.
      if (dark === 5)
        warnings.add(f - base < 4 ? `镜头 ${index}→${index + 1} 切点疑似黑场` : label + " 疑似黑场");
      if (f && f < count - 1 && Math.abs(last - next / stride) < 24 && Math.abs(last - avg) > 120)
        warnings.add(label + " 疑似单帧闪烁");
      last = avg;
    }
    base += length * 24;
  }
  return [...warnings];
}
