export interface AdCanvasCopy {
  headlines: [string, string];
  body: string;
  button: string;
  direction: "ltr" | "rtl";
}

const width = 1080;
const squareHeight = 1080;
const inset = 72;
const imageTop = 44;
const imageHeight = 490;
const headlineTop = 576;
const textWidth = width - inset * 2;
const fontStack = '"Noto Sans", "PingFang SC", "Hiragino Sans", "Noto Sans CJK SC", "Microsoft YaHei", sans-serif';

function font(weight: number, size: number) {
  return `${weight} ${size}px ${fontStack}`;
}

function wrap(context: CanvasRenderingContext2D, value: string, maxWidth: number) {
  const segmenter = new Intl.Segmenter(undefined, { granularity: "word" });
  return value.trim().split(/\r?\n/).flatMap((paragraph) => {
    const lines: string[] = [];
    let line = "";

    for (const { segment } of segmenter.segment(paragraph)) {
      const next = line ? line + segment : segment.trimStart();
      if (context.measureText(next).width <= maxWidth) {
        line = next;
        continue;
      }

      if (line.trim()) lines.push(line.trimEnd());
      line = segment.trimStart();
      if (context.measureText(line).width <= maxWidth) continue;

      const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });
      let part = "";
      for (const { segment: grapheme } of graphemes.segment(line)) {
        if (part && context.measureText(part + grapheme).width > maxWidth) {
          lines.push(part);
          part = "";
        }
        part += grapheme;
      }
      line = part;
    }

    if (line.trim() || lines.length === 0) lines.push(line.trimEnd());
    return lines;
  });
}

function writeLines(context: CanvasRenderingContext2D, lines: string[], x: number, y: number, lineHeight: number) {
  for (const [index, line] of lines.entries()) {
    context.fillText(line, x, y + index * lineHeight);
  }
}

export function loadAdImage(source: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("商品图无法读取，请重新上传图片。"));
    image.src = source;
  });
}

export function drawAds(canvases: [HTMLCanvasElement, HTMLCanvasElement], image: HTMLImageElement, copy: AdCanvasCopy) {
  const measuring = canvases[0].getContext("2d");
  if (!measuring) throw new Error("浏览器无法使用 Canvas，请切换浏览器后重试。");

  let headlineFontSize = 68;
  measuring.font = font(750, headlineFontSize);
  let headlines = copy.headlines.map((text) => wrap(measuring, text, textWidth));
  while (headlines.some((lines) => lines.length > 2) && headlineFontSize > 46) {
    headlineFontSize -= 2;
    measuring.font = font(750, headlineFontSize);
    headlines = copy.headlines.map((text) => wrap(measuring, text, textWidth));
  }

  const headlineLineHeight = Math.round(headlineFontSize * 1.22);
  const headlineHeight = Math.max(...headlines.map((lines) => lines.length)) * headlineLineHeight;
  measuring.font = font(500, 37);
  const body = wrap(measuring, copy.body, textWidth);
  measuring.font = font(750, 32);
  const button = wrap(measuring, copy.button, textWidth - 58);
  const buttonWidth = Math.min(textWidth, Math.max(...button.map((line) => measuring.measureText(line).width)) + 58);
  const buttonHeight = Math.max(70, button.length * 43 + 25);
  const bodyTop = headlineTop + headlineHeight + 22;
  const buttonTop = bodyTop + body.length * 53 + 32;
  const height = Math.max(squareHeight, buttonTop + buttonHeight + 62);
  const rtl = copy.direction === "rtl";
  const textStart = rtl ? width - inset : inset;
  const buttonLeft = rtl ? width - inset - buttonWidth : inset;

  for (const [index, canvas] of canvases.entries()) {
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("浏览器无法使用 Canvas，请切换浏览器后重试。");

    context.fillStyle = "#fcfaff";
    context.fillRect(0, 0, width, height);
    context.fillStyle = "#eee8fd";
    context.beginPath();
    context.roundRect(44, imageTop, width - 88, imageHeight, 34);
    context.fill();

    const scale = Math.min((width - 176) / image.naturalWidth, (imageHeight - 36) / image.naturalHeight);
    const scaledWidth = image.naturalWidth * scale;
    const scaledHeight = image.naturalHeight * scale;
    context.imageSmoothingQuality = "high";
    context.drawImage(image, (width - scaledWidth) / 2, imageTop + (imageHeight - scaledHeight) / 2, scaledWidth, scaledHeight);

    context.textBaseline = "top";
    context.textAlign = "start";
    context.direction = copy.direction;
    context.fillStyle = "#211a37";
    context.font = font(750, headlineFontSize);
    writeLines(context, headlines[index], textStart, headlineTop, headlineLineHeight);

    context.fillStyle = "#4b425f";
    context.font = font(500, 37);
    writeLines(context, body, textStart, bodyTop, 53);

    context.fillStyle = "#4d2db5";
    context.beginPath();
    context.roundRect(buttonLeft, buttonTop, buttonWidth, buttonHeight, 14);
    context.fill();
    context.font = font(750, 32);
    context.fillStyle = "#fff";
    writeLines(context, button, textStart + (rtl ? -29 : 29), buttonTop + (buttonHeight - button.length * 43) / 2 + 5, 43);
  }
}
