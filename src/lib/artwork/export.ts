import { downloadLocal, saveBlob } from "@/lib/download";
import { layerBounds, parseHexColor } from "./spaceMeasure";
import {
  composite,
  newCanvas,
  paintLayer,
  toBlob,
  toSvg,
  xml,
  type ArtLayer,
} from "./layout";

export interface ArtPage {
  name: string;
  base: HTMLCanvasElement;
  layers: ArtLayer[];
}
export async function exportArtwork(
  format: string,
  name: string,
  pages: ArtPage[],
) {
  if (!pages.length) throw new Error("请选择至少一张图像");
  const first = pages[0];
  if (format === "pptx") {
    const { default: Pptx } = await import("pptxgenjs");
    const ppt = new Pptx();
    const ratio = first.base.width / first.base.height;
    const w = 10,
      h = 10 / ratio;
    ppt.defineLayout({ name: "ART", width: w, height: h });
    ppt.layout = "ART";
    for (const page of pages) {
      const slide = ppt.addSlide();
      const pw = page.base.width,
        ph = page.base.height,
        k = Math.min(w / pw, h / ph),
        ox = (w - k * pw) / 2,
        oy = (h - k * ph) / 2;
      slide.addImage({
        data: page.base.toDataURL("image/png"),
        x: ox,
        y: oy,
        w: pw * k,
        h: ph * k,
      });
      for (const l of page.layers.filter((l) => !l.hidden)) {
        const x = ox + l.x * pw * k,
          y = oy + l.y * ph * k,
          color = l.color.replace("#", "");
        if (l.kind === "text")
          slide.addText(l.text, {
            x,
            y,
            w: l.width * pw * k,
            h:
              l.height * ph * k * Math.max(1, l.text.split("\n").length) * 1.25,
            margin: 0,
            fontFace: l.fontFamily?.split(",")[0].replace(/["']/g, "").trim() || "Arial",
            fontSize: l.height * ph * k * 72,
            bold: (l.weight ?? 600) >= 600,
            color,
            breakLine: false,
            valign: "top",
            fit: "shrink",
          });
        else if (l.kind === "rect" || l.kind === "ellipse")
          slide.addShape(
            l.kind === "rect" ? ppt.ShapeType.rect : ppt.ShapeType.ellipse,
            {
              x,
              y,
              w: l.width * pw * k,
              h: l.height * ph * k,
              line: { transparency: 100 },
              fill: { color },
            },
          );
        else {
          const layer = newCanvas(pw, ph);
          paintLayer(layer.getContext("2d")!, l, pw, ph, page.base);
          slide.addImage({
            data: layer.toDataURL(),
            x: ox,
            y: oy,
            w: pw * k,
            h: ph * k,
          });
        }
      }
    }
    await ppt.writeFile({ fileName: name + ".pptx" });
    return;
  }
  if (format === "gif") {
    const { GIFEncoder, quantize, applyPalette } = await import("gifenc");
    const enc = GIFEncoder();
    const w = 480,
      h = Math.max(1, Math.round((w * first.base.height) / first.base.width));
    for (const p of pages) {
      const c = newCanvas(w, h),
        ctx = c.getContext("2d")!;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, w, h);
      const im = composite(p.base, p.layers),
        k = Math.min(w / im.width, h / im.height);
      ctx.drawImage(
        im,
        (w - im.width * k) / 2,
        (h - im.height * k) / 2,
        im.width * k,
        im.height * k,
      );
      const rgba = ctx.getImageData(0, 0, w, h).data;
      const palette = quantize(rgba, 192);
      enc.writeFrame(applyPalette(rgba, palette), w, h, {
        palette,
        delay: 800,
        repeat: 0,
      });
    }
    enc.finish();
    saveBlob(
      new Blob([new Uint8Array(enc.bytes()).buffer], { type: "image/gif" }),
      name + ".gif",
    );
    return;
  }
  if (format === "html" || format === "prototype" || format === "pdf") {
    const doc =
      '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' +
      xml(name) +
      "</title><style>*{box-sizing:border-box}body{margin:0;background:#181a20}figure{max-width:1100px;margin:1rem auto;background:white;break-after:page}figure:last-child{break-after:auto}svg{display:block;width:100%;height:auto;max-height:96vh}@page{margin:0}@media print{body{background:white}figure{margin:0}svg{max-height:98vh}}</style>" +
      pages
        .map(
          (p) =>
            '<figure aria-label="' +
            xml(p.name) +
            '">' +
            toSvg(p.base, p.layers) +
            "</figure>",
        )
        .join("") +
      "</html>";
    if (format === "prototype") {
      const links = pages
        .map(
          (p, i) => '<a href="#screen-' + (i + 1) + '">' + xml(p.name) + "</a>",
        )
        .join("");
      const panels = pages
        .map(
          (p, i) =>
            '<section id="screen-' +
            (i + 1) +
            '" aria-label="' +
            xml(p.name) +
            '">' +
            toSvg(p.base, p.layers) +
            "</section>",
        )
        .join("");
      const css =
        "*{box-sizing:border-box}body{margin:0;background:#13161b;color:white;font:15px system-ui}nav{display:flex;gap:1rem;overflow:auto;padding:1rem}a{color:#eed5a8;white-space:nowrap}section{display:none;padding:1rem}section:target,main:not(:has(:target)) section:first-child{display:block}svg{display:block;max-width:100%;max-height:85vh;margin:auto}";
      downloadLocal(
        '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' +
          xml(name) +
          "</title><style>" +
          css +
          '</style><nav aria-label="页面">' +
          links +
          "</nav><main>" +
          panels +
          "</main></html>",
        name + "-原型.html",
        "text/html;charset=utf-8",
      );
      return;
    }
    if (format === "html")
      downloadLocal(doc, name + ".html", "text/html;charset=utf-8");
    else {
      const frame = document.createElement("iframe");
      frame.title = "打印交付页";
      frame.style.cssText =
        "position:fixed;right:0;bottom:0;width:1px;height:1px;border:0";
      frame.onload = () => {
        const win = frame.contentWindow;
        if (win) {
          win.onafterprint = () => frame.remove();
          win.focus();
          win.print();
        }
      };
      frame.srcdoc = doc;
      document.body.appendChild(frame);
    }
    return;
  }
  if (format === "psd") {
    saveBlob(await artworkPsd(pages), name + ".psd");
  } else if (format === "svg")
    downloadLocal(
      toSvg(first.base, first.layers),
      name + ".svg",
      "image/svg+xml",
    );
  else {
    const result = composite(first.base, first.layers);
    if (format === "jpeg") {
      const ctx = result.getContext("2d")!;
      ctx.globalCompositeOperation = "destination-over";
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, result.width, result.height);
    }
    saveBlob(
      await toBlob(result, format === "jpeg" ? "image/jpeg" : "image/png"),
      name + (format === "jpeg" ? ".jpg" : ".png"),
    );
  }
}

export async function artworkPsd(pages: ArtPage[]): Promise<Blob> {
  const first = pages[0];
  if (!first) throw Error("请选择至少一张图像");
  const { writePsd } = await import("ag-psd");
  const width = first.base.width,
    height = first.base.height;
  const groupLayers = (page: ArtPage) => {
    const originalW = page.base.width,
      originalH = page.base.height;
    const k = Math.min(width / originalW, height / originalH);
    const fit = (source: HTMLCanvasElement) => {
      if (source.width === width && source.height === height) return source;
      const c = newCanvas(width, height);
      c.getContext("2d")!.drawImage(
        source,
        (width - originalW * k) / 2,
        (height - originalH * k) / 2,
        originalW * k,
        originalH * k,
      );
      return c;
    };
    return [
      { name: "底图", canvas: fit(page.base) },
      ...page.layers.map((l) => {
        // Rasterise local layer bounds. Full-size canvases for every line of a
        // 4096px poster would retain 64 MiB per layer until PSD encoding.
        const box = layerBounds(l);
        const padding = l.kind === "text" ? l.height * originalH * 0.35 : 2;
        const tight = l.kind !== "path" && originalW === width && originalH === height;
        const x = tight ? Math.max(0, Math.floor(box.x * width - padding)) : 0;
        const y = tight ? Math.max(0, Math.floor(box.y * height - padding)) : 0;
        const right = tight ? Math.min(width, Math.ceil((box.x + box.width) * width + padding)) : originalW;
        const bottom = tight ? Math.min(height, Math.ceil((box.y + box.height) * height + padding)) : originalH;
        const c = newCanvas(right - x, bottom - y);
        const ctx = c.getContext("2d")!;
        ctx.translate(-x, -y);
        paintLayer(
          ctx,
          { ...l, hidden: false },
          originalW,
          originalH, page.base,
        );
        const layer = { name: l.text || l.kind, canvas: tight ? c : fit(c), left: x, top: y, hidden: !!l.hidden };
        if (l.kind !== "text" || !l.text.trim()) return layer;
        const [r, g, b] = parseHexColor(l.color) ?? [0, 0, 0];
        const fontSize = l.height * originalH * k;
        const family = l.fontFamily?.split(",")[0].replace(/["']/g, "").trim();
        const left = (width - originalW * k) / 2 + l.x * originalW * k;
        const top = (height - originalH * k) / 2 + l.y * originalH * k;
        return {
          ...layer,
          text: {
            text: l.text,
            transform: [1, 0, 0, 1, left, top + fontSize * 0.88],
            style: {
              font: { name: !family || family === "sans-serif" ? "ArialMT" : family },
              fontSize, leading: fontSize * 1.2, autoLeading: false,
              fauxBold: (l.weight ?? 600) >= 600,
              fillColor: { r, g, b },
            },
          },
        };
      }),
    ];
  };
  const children =
    pages.length === 1
      ? groupLayers(first)
      : pages.map((page, i) => ({
          name: page.name,
          hidden: i > 0,
          children: groupLayers(page),
        }));
  const bytes = writePsd(
    { width, height, canvas: composite(first.base, first.layers), children },
    { trimImageData: true },
  );
  return new Blob([bytes], { type: "image/vnd.adobe.photoshop" });
}
