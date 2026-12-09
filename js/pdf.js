// 写真帳を PDF でも作る（iPhone の簡易表示では Excel が崩れるため、確認用）。
// Excel（js/excel.js）と同じ行・列の位置関係で、1ページずつ画像に描いて PDF にする。
// 文字も画像として描くので、フォントの心配がない。
const AlbumPdf = (() => {
  const PT_W = 595.28, PT_H = 841.89;  // A4（ポイント）
  const S = 2.5;                       // 1ポイントあたりの画素数（画質）
  const COLPX = 15;                    // Excel の1列（幅2.13）の画素数
  const PX = pt => pt * 96 / 72;       // 行の高さ（pt）→ 画素
  const ROWPX = PX(12.75);
  const FONT = '"Hiragino Sans", "Hiragino Kaku Gothic ProN", "Yu Gothic", "Meiryo", sans-serif';
  const PER_PAGE = 67, LINES = 9;

  // ---- 1ページ分の画用紙 ----
  function newPage() {
    const cv = document.createElement('canvas');
    cv.width = Math.round(PT_W * S);
    cv.height = Math.round(PT_H * S);
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, cv.width, cv.height);
    return { cv, ctx };
  }

  // 印刷範囲（画素）を、余白の内側にページいっぱい（縦横比はそのまま）で置く座標変換
  function fitArea(ctx, wPx, hPx, m) {
    const availW = PT_W - m.left - m.right, availH = PT_H - m.top - m.bottom;
    const k = Math.min(availW / (wPx * 0.75), availH / (hPx * 0.75)) * 0.75; // 画素 → pt
    const x0 = m.left + (availW - wPx * k) / 2;   // 左右中央
    ctx.setTransform(S * k, 0, 0, S * k, S * x0, S * m.top);
  }

  function text(ctx, s, x1, y1, x2, y2, sizePt, align = 'left', shrink = false) {
    if (s === null || s === undefined || s === '') return;
    s = String(s);
    let size = PX(sizePt);
    ctx.font = `${size}px ${FONT}`;
    const pad = 3, avail = x2 - x1 - pad * 2;
    if (shrink) {
      const w = ctx.measureText(s).width;
      if (w > avail) { size = size * avail / w; ctx.font = `${size}px ${FONT}`; }
    }
    ctx.fillStyle = '#000';
    ctx.textBaseline = 'middle';
    const ym = (y1 + y2) / 2;
    if (align === 'distributed' && s.length > 1) {
      // 均等割付：先頭と末尾を両端にそろえ、文字の間を等しく空ける
      const chars = [...s];
      const ws = chars.map(c => ctx.measureText(c).width);
      const gap = (avail - ws.reduce((a, b) => a + b, 0)) / (chars.length - 1);
      let x = x1 + pad;
      ctx.textAlign = 'left';
      chars.forEach((c, i) => { ctx.fillText(c, x, ym); x += ws[i] + gap; });
      return;
    }
    if (align === 'center' || align === 'distributed') { ctx.textAlign = 'center'; ctx.fillText(s, (x1 + x2) / 2, ym); }
    else if (align === 'right') { ctx.textAlign = 'right'; ctx.fillText(s, x2 - pad, ym); }
    else { ctx.textAlign = 'left'; ctx.fillText(s, x1 + pad, ym); }
  }

  function hline(ctx, x1, x2, y, dotted) {
    ctx.beginPath();
    ctx.strokeStyle = '#000';
    ctx.lineWidth = dotted ? 0.7 : 1;
    ctx.setLineDash(dotted ? [1.5, 1.5] : []);
    ctx.moveTo(x1, y); ctx.lineTo(x2, y);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // ---- 表紙（Excel の「表紙」シートと同じ位置） ----
  function drawCover(c) {
    const { cv, ctx } = newPage();
    fitArea(ctx, 39 * COLPX, 61 * ROWPX, { left: 50.4, right: 50.4, top: 54, bottom: 54 });
    const X = col => (col - 1) * COLPX, Y = row => (row - 1) * ROWPX;
    const put = (r1, c1, r2, c2, v, size = 14, align = 'distributed', line = false) => {
      text(ctx, v, X(c1), Y(r1), X(c2 + 1), Y(r2 + 1), size, align);
      if (line) hline(ctx, X(c1), X(c2 + 1), Y(r2 + 1), false);
    };
    put(13, 12, 15, 32, c.title, 24, 'distributed', true);
    put(27, 6, 29, 13, '物件名');
    put(27, 15, 29, 38, c.property, 14, 'left', true);
    put(32, 6, 34, 13, '点検名');
    put(32, 15, 34, 38, c.work, 14, 'left', true);
    put(42, 6, 44, 13, '点検日');
    const rows = (!c.end || c.end === c.start) ? [[42, '', c.start]] : [[42, '開始', c.start], [45, '終了', c.end]];
    for (const [row, lab, date] of rows) {
      if (!date) continue;
      const [y, m, d] = date.split('-').map(Number);
      if (lab) put(row, 15, row + 2, 19, lab);
      put(row, 23, row + 2, 28, y, 14, 'center', true);
      put(row, 29, row + 2, 30, '年', 14, 'center', true);
      put(row, 31, row + 2, 32, m, 14, 'center', true);
      put(row, 33, row + 2, 34, '月', 14, 'center', true);
      put(row, 35, row + 2, 36, d, 14, 'center', true);
      put(row, 37, row + 2, 38, '日', 14, 'center', true);
    }
    return cv;
  }

  function loadImg(dataUrl) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('写真を読み込めませんでした'));
      img.src = dataUrl;
    });
  }

  // ---- 写真ページ（Excel の「写真」シートの1ページ分） ----
  async function drawPhotoPage(photos, p, header) {
    const { cv, ctx } = newPage();
    // ページ上の見出し（Excel のヘッダー右側と同じ）
    ctx.setTransform(S, 0, 0, S, 0, 0);
    ctx.font = `9px ${FONT}`;
    ctx.fillStyle = '#000';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(header, PT_W - 36, 21.6 + 6);

    const rowH = [PX(30), PX(12.4)];
    for (let i = 2; i < PER_PAGE; i++) rowH.push(ROWPX);
    const ys = [0];
    rowH.forEach(h => ys.push(ys[ys.length - 1] + h));
    fitArea(ctx, 43 * COLPX, ys[PER_PAGE], { left: 36, right: 36, top: 43.2, bottom: 36 });
    const X = col => (col - 1) * COLPX, Y = r => ys[r - 1];   // r はページ内の行（1始まり）

    const boxH = Math.floor(20 * 12.75 * 96 / 72), boxW = 27 * COLPX;
    for (let k = 0; k < 3; k++) {
      const idx = p * 3 + k;
      const s = 3 + k * 22;
      if (idx >= photos.length) {
        text(ctx, '余　白', X(4), Y(s), X(31), Y(s + 20), 24, 'center');
        continue;
      }
      const item = photos[idx];
      text(ctx, '№', X(33), Y(s), X(35), Y(s + 2), 10.5, 'center');
      text(ctx, idx + 1, X(35), Y(s), X(37), Y(s + 2), 10.5, 'center');
      hline(ctx, X(33), X(43), Y(s + 2), true);
      for (let i = 0; i < LINES; i++) {
        const r = s + 2 + i * 2;
        text(ctx, (item.lines || [])[i], X(33), Y(r), X(43), Y(r + 2), 10.5, 'left', true);
        hline(ctx, X(33), X(43), Y(r + 2), true);
      }
      const sc = Math.min((boxW - 10) / item.w, (boxH - 8) / item.h);
      const w = Math.floor(item.w * sc), h = Math.floor(item.h * sc);
      const img = await loadImg(item.dataUrl);
      ctx.drawImage(img, X(4) + Math.floor((boxW - w) / 2), Y(s) + Math.floor((boxH - h) / 2), w, h);
      img.src = '';
    }
    text(ctx, `P.${p + 1}`, X(30), Y(PER_PAGE), X(43), Y(PER_PAGE + 1), 10.5, 'right');
    return cv;
  }

  // ---- JPEG の画像を1ページずつ並べた PDF を組み立てる ----
  async function canvasToJpeg(cv) {
    const blob = await new Promise(res => cv.toBlob(res, 'image/jpeg', 0.85));
    const out = { bytes: new Uint8Array(await blob.arrayBuffer()), w: cv.width, h: cv.height };
    cv.width = cv.height = 0;   // メモリを返す
    return out;
  }

  function makePdf(pages) {
    const enc = new TextEncoder();
    const parts = [];
    let len = 0;
    const offsets = [];
    const push = d => { const b = typeof d === 'string' ? enc.encode(d) : d; parts.push(b); len += b.length; };
    const obj = (n, body) => { offsets[n] = len; push(`${n} 0 obj\n`); body(); push('\nendobj\n'); };
    push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
    const n = pages.length;
    // 1: カタログ、2: ページ一覧、以降1ページにつき3つ（ページ・内容・画像）
    const pageNo = i => 3 + i * 3;
    obj(1, () => push('<< /Type /Catalog /Pages 2 0 R >>'));
    obj(2, () => push(`<< /Type /Pages /Kids [${pages.map((_, i) => `${pageNo(i)} 0 R`).join(' ')}] /Count ${n} >>`));
    pages.forEach((pg, i) => {
      const P = pageNo(i);
      const content = `q ${PT_W} 0 0 ${PT_H} 0 0 cm /Im0 Do Q`;
      obj(P, () => push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PT_W} ${PT_H}] /Resources << /XObject << /Im0 ${P + 2} 0 R >> >> /Contents ${P + 1} 0 R >>`));
      obj(P + 1, () => push(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`));
      obj(P + 2, () => {
        push(`<< /Type /XObject /Subtype /Image /Width ${pg.w} /Height ${pg.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${pg.bytes.length} >>\nstream\n`);
        push(pg.bytes);
        push('\nendstream');
      });
    });
    const total = 3 + n * 3;
    const xref = len;
    let x = `xref\n0 ${total}\n0000000000 65535 f \n`;
    for (let k = 1; k < total; k++) x += String(offsets[k]).padStart(10, '0') + ' 00000 n \n';
    push(x);
    push(`trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
    return new Blob(parts, { type: 'application/pdf' });
  }

  // photos: [{ lines, dataUrl, w, h }]（Excel と同じもの）
  async function build(coverInfo, photos, onProgress = () => {}) {
    const header = `${coverInfo.property}　${coverInfo.work}`;
    const pages = [await canvasToJpeg(drawCover(coverInfo))];
    const count = Math.max(1, Math.ceil(photos.length / 3));
    for (let p = 0; p < count; p++) {
      onProgress(p + 1, count);
      pages.push(await canvasToJpeg(await drawPhotoPage(photos, p, header)));
    }
    return makePdf(pages);
  }

  return { build };
})();
