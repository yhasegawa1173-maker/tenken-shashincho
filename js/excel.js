// 写真帳（表紙＋写真ページ、A4縦・1ページ3枚）を Excel(.xlsx) で作る。
// 体裁は Mac 側の写真帳スキル（build_album.py）と同じ。数値を変えるときは両方そろえること。
const Album = (() => {
  const FONT = 'ＭＳ Ｐゴシック';
  const COLW = 2.13;     // 見本と同じ列幅
  const COLPX = 15;      // 幅2.13の列は約15px（20pxと見積もると写真が説明欄にはみ出す）
  const ROWPT = 12.75;
  const PER_PAGE = 67;   // 1ページの行数（見出し行＋3枠×22行＋ページ番号行）
  const LINES = 9;       // 説明欄の段数（1段=2行）
  const EMU = 9525;      // 1px あたりの EMU

  const f = (size = 10.5) => ({ name: FONT, size });
  const hair = { style: 'hair' };
  const thin = { style: 'thin' };

  function cover(ws, c) {
    for (let col = 1; col < 40; col++) ws.getColumn(col).width = COLW;
    for (let r = 1; r < 62; r++) ws.getRow(r).height = ROWPT;

    function put(r1, c1, r2, c2, v, size = 14, align = 'distributed', line = false) {
      ws.mergeCells(r1, c1, r2, c2);
      const cell = ws.getCell(r1, c1);
      cell.value = v;
      cell.font = f(size);
      cell.alignment = { horizontal: align, vertical: 'middle' };
      if (line) for (let col = c1; col <= c2; col++) ws.getCell(r2, col).border = { bottom: thin };
    }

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
    ws.pageSetup = {
      paperSize: 9, orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 1,
      horizontalCentered: true, printArea: 'A1:AM61',
    };
    ws.views = [{ showGridLines: false }];
  }

  // photos: [{ lines: [...], dataUrl, w, h }]
  function photoSheet(wb, ws, photos, header) {
    const pages = Math.max(1, Math.ceil(photos.length / 3));
    for (let col = 1; col < 45; col++) ws.getColumn(col).width = COLW;
    const boxH = Math.floor(20 * ROWPT * 96 / 72);
    const boxW = 27 * COLPX;
    for (let p = 0; p < pages; p++) {
      const base = p * PER_PAGE + 1;
      ws.getRow(base).height = 30;
      ws.getRow(base + 1).height = 12.4;
      for (let r = base + 2; r < base + PER_PAGE; r++) ws.getRow(r).height = ROWPT;
      for (let k = 0; k < 3; k++) {
        const idx = p * 3 + k;
        const s = base + 2 + k * 22;        // 写真枠の先頭行（D〜AD列×20行）
        ws.mergeCells(s, 4, s + 19, 30);
        if (idx >= photos.length) {
          const c = ws.getCell(s, 4);
          c.value = '余　白';
          c.font = f(24);
          c.alignment = { horizontal: 'center', vertical: 'middle' };
          continue;
        }
        const item = photos[idx];
        const lines = (item.lines || []).slice(0, LINES);
        // №欄（AG:AH=「№」、AI:AJ=番号）
        ws.mergeCells(s, 33, s + 1, 34);
        ws.mergeCells(s, 35, s + 1, 36);
        ws.mergeCells(s, 37, s + 1, 42);
        for (const [col, v] of [[33, '№'], [35, idx + 1]]) {
          const c = ws.getCell(s, col);
          c.value = v;
          c.font = f();
          c.alignment = { horizontal: 'center', vertical: 'middle' };
        }
        for (let col = 33; col <= 42; col++) ws.getCell(s + 1, col).border = { bottom: hair };
        // 説明欄（2行ずつ9段、点線の下罫線）。長い文字は縮小して枠に収める
        for (let i = 0; i < LINES; i++) {
          const r = s + 2 + i * 2;
          ws.mergeCells(r, 33, r + 1, 42);
          const c = ws.getCell(r, 33);
          if (lines[i]) c.value = lines[i];
          c.font = f();
          c.alignment = { horizontal: 'left', vertical: 'middle', shrinkToFit: true };
          for (let col = 33; col <= 42; col++) ws.getCell(r + 1, col).border = { bottom: hair };
        }
        // 写真：枠の中央に貼る
        const sc = Math.min((boxW - 10) / item.w, (boxH - 8) / item.h);
        const w = Math.floor(item.w * sc), h = Math.floor(item.h * sc);
        const offx = Math.floor((boxW - w) / 2), offy = Math.floor((boxH - h) / 2);
        const imageId = wb.addImage({ base64: item.dataUrl, extension: 'jpeg' });
        ws.addImage(imageId, {
          tl: { nativeCol: 3, nativeColOff: offx * EMU, nativeRow: s - 1, nativeRowOff: offy * EMU },
          ext: { width: w, height: h },
          editAs: 'oneCell',
        });
      }
      const c = ws.getCell(base + PER_PAGE - 1, 42);
      c.value = `P.${p + 1}`;
      c.font = f();
      c.alignment = { horizontal: 'right' };
      if (p < pages - 1) ws.getRow(base + PER_PAGE - 1).addPageBreak();
    }
    ws.pageSetup = {
      paperSize: 9, orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: pages,
      horizontalCentered: true, printArea: `A1:AQ${pages * PER_PAGE}`,
      margins: { left: 0.5, right: 0.5, top: 0.6, bottom: 0.5, header: 0.3, footer: 0.3 },
    };
    if (header) ws.headerFooter = { oddHeader: '&R&9' + header.replace(/&/g, '&&') };
    ws.views = [{ showGridLines: false }];
  }

  async function build(coverInfo, photos) {
    const wb = new ExcelJS.Workbook();
    cover(wb.addWorksheet('表紙'), coverInfo);
    const header = `${coverInfo.property}　${coverInfo.work}`;
    photoSheet(wb, wb.addWorksheet('写真'), photos, header);
    const buf = await wb.xlsx.writeBuffer();
    return new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  }

  return { build, LINES };
})();
