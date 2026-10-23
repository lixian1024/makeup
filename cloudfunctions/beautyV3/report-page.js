const path = require("path");
const { createCanvas, GlobalFonts } = require("@napi-rs/canvas");
const {
  fitCrop,
  mapPoints,
  deriveGuides,
  bounds,
} = require("./report-geometry");
const W = 1408,
  H = 2048,
  FAMILY = "BeautyReportSans";
let registered = false;
function registerFont() {
  if (!registered) {
    if (
      !GlobalFonts.registerFromPath(
        path.join(__dirname, "report-assets/NotoSansCJKsc-Regular.otf"),
        FAMILY,
      )
    )
      throw new Error("中文报告字体不可用");
    registered = true;
  }
}
const around = (b, x = 1, y = x, dy = 0) => {
  const w = Math.max(1, b[2] - b[0]) * x,
    h = Math.max(1, b[3] - b[1]) * y,
    cx = (b[0] + b[2]) / 2,
    cy = (b[1] + b[3]) / 2 + dy;
  return [cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2];
};
const item = (part, pattern) =>
  part?.items?.find((i) => pattern.test(i.title))?.detail ||
  part?.summary ||
  "照片未提供足够依据，建议补充清晰照片。";

class Page {
  constructor(photo, geometry, accent = "#593f49") {
    registerFont();
    this.canvas = createCanvas(W, H);
    this.c = this.canvas.getContext("2d");
    this.photoSource = photo;
    this.g = geometry;
    this.accent = accent;
    this.supplements = [];
    this.c.fillStyle = "#fbf7f8";
    this.c.fillRect(0, 0, W, H);
    this.card([15, 15, W - 30, H - 30], "#fbf7f8", 32, "#b77c92", 6);
    this.card([30, 30, W - 60, H - 60], "#fbf7f8", 24, "#ead1dc", 2);
  }
  card(
    [x, y, w, h],
    fill = "#fff",
    radius = 23,
    stroke = "#e4d4dc",
    lineWidth = 1,
  ) {
    const c = this.c;
    c.beginPath();
    c.roundRect(x, y, w, h, radius);
    c.fillStyle = fill;
    c.fill();
    if (stroke) {
      c.strokeStyle = stroke;
      c.lineWidth = lineWidth;
      c.stroke();
    }
  }
  font(size, bold = false) {
    this.c.font = `${bold ? "bold " : ""}${size}px ${FAMILY}`;
  }
  text(x, y, value, size = 28, color = "#593f49", bold = false) {
    if(bold && String(value).length<50 && size>=29)this.sectionTitle=String(value);
    this.font(size, bold);
    this.c.fillStyle = color;
    this.c.textBaseline = "top";
    this.c.fillText(String(value), x, y);
  }
  block([x, y, w, h], value, size = 29, color = "#593f49", bold = false) {
    const c = this.c;
    let lines, lh;
    const wrap = () => {
      const out = [];
      for (const para of String(value || "").split("\n")) {
        let line = "";
        for (const ch of Array.from(para)) {
          if (line && c.measureText(line + ch).width > w) {
            if ("，。；：！？、）》」』”’".includes(ch) && line.length > 1) {
              out.push(line.slice(0, -1));
              line = line.slice(-1) + ch;
            } else {
              out.push(line);
              line = ch;
            }
          } else line += ch;
        }
        out.push(line);
      }
      return out;
    };
    for (; size >= 22; size -= 2) {
      this.font(size, bold);
      lh = Math.round(size * 1.4);
      lines = wrap();
      if (lines.length * lh <= h) break;
    }
    size = Math.max(22, size);
    this.font(size, bold);
    lh = Math.round(size * 1.4);
    const limit = Math.max(1, Math.floor(h / lh));
    if (lines.length > limit) {
      this.addSupplement(this.sectionTitle||'报告说明',String(value));
      // The complete paragraph is rendered below, in the same PNG. Never lose advice.
      const notice='见补充说明';
      const notices=[];let line='';
      for(const ch of notice){if(line&&c.measureText(line+ch).width>w){notices.push(line);line=ch;}else line+=ch;}
      if(line)notices.push(line);
      lines=lines.slice(0,Math.max(0,limit-notices.length)).concat(notices.slice(0,limit));
    }
    lines.forEach((line, i) =>
      this.text(x, y + i * lh, line, size, color, bold),
    );
  }
  addSupplement(title,value){
    if(value&&!this.supplements.some(row=>row.value===String(value)))this.supplements.push({title,value:String(value)});
  }
  photo(box, target, circle = false) {
    const crop = fitCrop(
        this.photoSource.width,
        this.photoSource.height,
        box,
        target[2] / target[3],
      ),
      [x, y, w, h] = target,
      c = this.c;
    c.save();
    c.beginPath();
    if (circle)
      c.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
    else c.roundRect(x, y, w, h, 18);
    c.clip();
    c.drawImage(
      this.photoSource.image,
      crop[0],
      crop[1],
      crop[2] - crop[0],
      crop[3] - crop[1],
      x,
      y,
      w,
      h,
    );
    c.restore();
    return { crop, target };
  }
  poly(
    points,
    p,
    color = "rgba(255,255,255,.93)",
    width = 2,
    dots = false,
    closed = false,
    dashed = false,
  ) {
    const pts = mapPoints(points, p.crop, p.target),
      c = this.c;
    c.save();
    c.beginPath();
    c.rect(...p.target);
    c.clip();
    c.beginPath();
    pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
    if (closed) c.closePath();
    c.lineWidth = width;
    c.strokeStyle = color;
    c.setLineDash(dashed ? [8, 6] : []);
    c.shadowColor = "rgba(10,35,40,.4)";
    c.shadowBlur = 2;
    c.stroke();
    if (dots) {
      c.setLineDash([]);
      for (const [x, y] of pts) {
        c.beginPath();
        c.arc(x, y, 3, 0, Math.PI * 2);
        c.fillStyle = color;
        c.fill();
      }
    }
    c.restore();
  }
  label(point, p, value, color) {
    const [x, y] = mapPoints(
        [point, [point[0] + 1, point[1]]],
        p.crop,
        p.target,
      )[0],
      c = this.c;
    this.font(21, true);
    const w = c.measureText(value).width;
    const tx = Math.min(
        p.target[0] + p.target[2] - w - 6,
        Math.max(p.target[0] + 6, x),
      ),
      ty = Math.min(
        p.target[1] + p.target[3] - 30,
        Math.max(p.target[1] + 4, y - 11),
      );
    c.fillStyle = "rgba(24,44,54,.65)";
    c.fillRect(tx - 3, ty - 2, w + 6, 29);
    this.text(tx, ty, value, 21, color, true);
  }
  guides(p) {
    const g = deriveGuides(this.g.regions),
      [left, , , , , right] = g.fiveEyeBoundaries,
      k = (g.levels[3] - g.levels[0]) / 340,
      blue = "#a0e9f1",
      gold = "#ffdb91";
    const line = (points, color, dash = true) =>
      this.poly(points.map(g.unalign), p, color, 1.7, false, false, dash);
    g.levels.forEach((v, i) => {
      line(
        [
          [left - 8 * k, v],
          [right + 10 * k, v],
        ],
        blue,
      );
      this.label(
        g.unalign([right + 16 * k, v]),
        p,
        ["额部参考", "眉间线", "鼻底线", "下巴线"][i],
        i ? blue : gold,
      );
    });
    for (let i = 0; i < 3; i++) {
      const u = left - 25 * k;
      line(
        [
          [u + 5 * k, g.levels[i]],
          [u, g.levels[i]],
          [u, g.levels[i + 1]],
          [u + 5 * k, g.levels[i + 1]],
        ],
        blue,
        i === 0,
      );
      this.label(
        g.unalign([u - 54 * k, (g.levels[i] + g.levels[i + 1]) / 2]),
        p,
        ["上庭*", "中庭", "下庭"][i],
        blue,
      );
    }
    const v = g.eyeV + 50 * k;
    line(
      [
        [left, v],
        [right, v],
      ],
      gold,
      false,
    );
    g.fiveEyeBoundaries.forEach((u) =>
      line(
        [
          [u, g.eyeV - 12 * k],
          [u, v + 7 * k],
        ],
        gold,
      ),
    );
    for (let i = 0; i < 5; i++)
      this.label(
        g.unalign([
          (g.fiveEyeBoundaries[i] + g.fiveEyeBoundaries[i + 1]) / 2 - 4 * k,
          v + 20 * k,
        ]),
        p,
        String(i + 1),
        gold,
      );
  }
  footer(extra = "") {
    this.block(
      [68, 1950, 1270, 72],
      extra ||
        "仅依据当前照片观察，光线、妆容、透视与遮挡会影响判断。\n轮廓与辅助线仅供参考；发际线未确认，不作上庭比例或毫米测量。",
      22,
      "#75666d",
    );
  }
  bytes() {
    if(this.supplements.length&&!this.appendedSupplements){
      this.font(26);const lineHeight=37;
      const parts=this.supplements.map(row=>{
        const lines=[];for(const para of row.value.split('\n')){let line='';for(const ch of Array.from(para)){if(line&&this.c.measureText(line+ch).width>1220){lines.push(line);line=ch;}else line+=ch;}lines.push(line);}
        return {...row,lines,height:58+lines.length*lineHeight+30};
      });
      const height=H+140+parts.reduce((sum,row)=>sum+row.height,0);
      const expanded=createCanvas(W,height),context=expanded.getContext('2d');
      context.fillStyle='#fbf7f8';context.fillRect(0,0,W,height);context.drawImage(this.canvas,0,0);
      this.canvas=expanded;this.c=context;this.appendedSupplements=true;
      this.card([15,H+15,W-30,height-H-30],'#fbf7f8',24,'#b77c92',3);
      this.text(68,H+38,'补充说明 · 完整文字',36,this.accent,true);
      let y=H+108;
      for(const part of parts){this.text(68,y,part.title,29,this.accent,true);y+=48;for(const line of part.lines){this.text(68,y,line,26,'#593f49');y+=lineHeight;}y+=40;}
    }
    return this.canvas.toBuffer("image/png");
  }
}

module.exports = { Page, around, item };
