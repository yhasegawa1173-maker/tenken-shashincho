// 画面の組み立てと操作。画面は URL の # で切り替える。
//   #/            点検の一覧
//   #/new         新しい点検（施設と設備を選ぶ）
//   #/insp/ID     点検（写真を撮る・説明を直す・Excelを作る）
//   #/facilities  施設の一覧　　#/facility/ID  施設の編集
//   #/settings    設定
const $app = document.getElementById('app');
const thumbUrls = new Map();   // 写真ID → サムネイルの表示用URL

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const go = h => { location.hash = h; };

function toast(msg) {
  const t = document.createElement('div');
  t.className = 'toast';
  t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 2500);
}

// ---- 写真の読み込み（長辺1400pxに縮小。元の写真は変えない） ----
// iPhone の Safari で取り込みが途中から失敗しないように、次の点に気をつけている。
// ・選択用の input を画面に置いておく（置かないと、選んだあとの知らせが届かないことがある）
// ・写真は Blob ではなく ArrayBuffer で保存する（Safari では保存した Blob が後で読めなくなることがある）
// ・使い終わった canvas はすぐ大きさ0にして、メモリを返す
function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve({ img, done: () => URL.revokeObjectURL(url) });
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('写真を読み込めませんでした')); };
    img.src = url;
  });
}

async function resize(src, sw, sh, max, quality) {
  const sc = Math.min(1, max / Math.max(sw, sh));
  const w = Math.round(sw * sc), h = Math.round(sh * sc);
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(src, 0, 0, w, h);   // 向き（EXIF）はブラウザが反映済み
  const blob = await new Promise(res => cv.toBlob(res, 'image/jpeg', quality));
  cv.width = cv.height = 0;
  if (!blob) throw new Error('写真の縮小に失敗しました');
  return { buf: await blob.arrayBuffer(), w, h };
}

async function savePhoto(file) {
  const { img, done } = await loadImage(file);
  try {
    const full = await resize(img, img.naturalWidth, img.naturalHeight, 1400, 0.85);
    const thumb = await resize(img, img.naturalWidth, img.naturalHeight, 360, 0.7);
    const id = newId();
    await DB.put('photos', { id, full: full.buf, thumb: thumb.buf, w: full.w, h: full.h });
    return id;
  } finally {
    img.src = '';
    done();
  }
}

// 保存の形（前の版は Blob、今は ArrayBuffer）のどちらでも読めるようにする
const asBlob = d => (d instanceof Blob ? d : new Blob([d], { type: 'image/jpeg' }));

async function thumbUrl(id) {
  if (!thumbUrls.has(id)) {
    const p = await DB.get('photos', id);
    if (!p) return '';
    thumbUrls.set(id, URL.createObjectURL(asBlob(p.thumb)));
  }
  return thumbUrls.get(id);
}

function pickFiles(multiple) {
  return new Promise(resolve => {
    document.getElementById('picker')?.remove();
    const input = document.createElement('input');
    input.id = 'picker';
    input.type = 'file';
    input.accept = 'image/*';
    input.multiple = multiple;
    input.style.display = 'none';
    document.body.appendChild(input);
    const finish = files => { input.remove(); resolve(files); };
    input.addEventListener('change', () => finish([...input.files]));
    input.addEventListener('cancel', () => finish([]));
    input.click();
  });
}

// 取り込み中の表示
function busy(msg) {
  let el = document.getElementById('busy');
  if (!msg) { el?.remove(); return; }
  if (!el) {
    el = document.createElement('div');
    el.id = 'busy';
    el.className = 'busy';
    document.body.appendChild(el);
  }
  el.textContent = msg;
}

// ---- 点検の一覧 ----
async function viewHome() {
  const list = (await DB.all('inspections')).sort((a, b) => b.updatedAt - a.updatedAt);
  const rows = list.map(i => {
    const slots = i.sections.flatMap(s => s.slots);
    const done = slots.filter(s => s.photoId).length;
    return `<a class="card" href="#/insp/${i.id}">
      <div class="card-title">${esc(i.cover.property)}</div>
      <div class="card-sub">${esc(i.cover.work)}　${esc(i.cover.start)}</div>
      <div class="card-sub">写真 ${done} / ${slots.length} 枠</div></a>`;
  }).join('');
  $app.innerHTML = `
    <header><h1>点検写真帳</h1></header>
    <main>
      <button class="primary big" onclick="go('#/new')">＋ 新しい点検</button>
      <h2>作成中の点検</h2>
      ${rows || '<p class="muted">まだありません。初めての方は「使い方」をご覧ください。</p>'}
      <div class="links">
        <a href="#/facilities">施設の管理</a>
        <a href="#/help">使い方</a>
        <a href="#/settings">設定</a>
      </div>
    </main>`;
}

// ---- 設備のチェック欄（施設の編集と新しい点検で共通） ----
function equipmentChecks(selected) {
  return EQUIPMENT_TEMPLATES.map(t => `
    <label class="check"><input type="checkbox" name="eq" value="${t.key}" ${selected.includes(t.key) ? 'checked' : ''}>
    <span>${esc(t.name)}</span></label>`).join('');
}
const checkedEquipment = () => [...document.querySelectorAll('input[name=eq]:checked')].map(e => e.value);

// ---- 施設 ----
async function viewFacilities() {
  const list = (await DB.all('facilities')).sort((a, b) => a.name.localeCompare(b.name, 'ja'));
  $app.innerHTML = `
    <header><a class="back" href="#/">‹ 戻る</a><h1>施設の管理</h1></header>
    <main>
      <button class="primary" onclick="go('#/facility/new')">＋ 施設を追加</button>
      ${list.map(f => `<a class="card" href="#/facility/${f.id}">
        <div class="card-title">${esc(f.name)}</div>
        <div class="card-sub">${f.equipment.map(k => esc(findTemplate(k)?.name ?? k)).join('・') || '設備なし'}</div></a>`).join('')
        || '<p class="muted">まだありません。点検を始めるときにも登録できます。</p>'}
    </main>`;
}

async function viewFacility(id) {
  const f = id === 'new' ? { id: newId(), name: '', equipment: [] } : await DB.get('facilities', id);
  if (!f) return go('#/facilities');
  $app.innerHTML = `
    <header><a class="back" href="#/facilities">‹ 戻る</a><h1>施設の編集</h1></header>
    <main>
      <label class="field">施設名<input id="fname" value="${esc(f.name)}" placeholder="例：○○ホーム"></label>
      <h2>設置されている設備</h2>
      <div class="checks">${equipmentChecks(f.equipment)}</div>
      <button class="primary" id="save">保存</button>
      ${id === 'new' ? '' : '<button class="danger" id="del">この施設を削除</button>'}
    </main>`;
  document.getElementById('save').onclick = async () => {
    f.name = document.getElementById('fname').value.trim();
    if (!f.name) return toast('施設名を入れてください');
    f.equipment = checkedEquipment();
    await DB.put('facilities', f);
    toast('保存しました');
    go('#/facilities');
  };
  const del = document.getElementById('del');
  if (del) del.onclick = async () => {
    if (!confirm(`「${f.name}」を削除しますか？（作成済みの点検は残ります）`)) return;
    await DB.del('facilities', f.id);
    go('#/facilities');
  };
}

// ---- 新しい点検 ----
async function viewNew() {
  const facilities = (await DB.all('facilities')).sort((a, b) => a.name.localeCompare(b.name, 'ja'));
  const d = new Date();
  $app.innerHTML = `
    <header><a class="back" href="#/">‹ 戻る</a><h1>新しい点検</h1></header>
    <main>
      <label class="field">施設名
        <input id="fname" list="fac-list" placeholder="例：○○ホーム" autocomplete="off"></label>
      <datalist id="fac-list">${facilities.map(f => `<option value="${esc(f.name)}">`).join('')}</datalist>
      <h2>点検する消防設備</h2>
      <div class="checks" id="checks">${equipmentChecks([])}</div>
      <button class="primary big" id="create">この内容で写真帳を作成</button>
      <details class="cover">
        <summary>表紙の内容（必要なときだけ変更）</summary>
        <label class="field">表題<input id="title" value="点検写真帳"></label>
        <label class="field">点検名<input id="work" value="${d.getFullYear()}年${d.getMonth() + 1}月 消防設備点検"></label>
        <div class="row2">
          <label class="field">点検日<input type="date" id="start" value="${today()}"></label>
          <label class="field">終了日（1日なら空欄）<input type="date" id="end"></label>
        </div>
      </details>
    </main>`;
  // 前に使った施設名を入れたら、前回の設備にチェックを入れる
  const $name = document.getElementById('fname');
  $name.addEventListener('change', () => {
    const f = facilities.find(x => x.name === $name.value.trim());
    if (f) document.getElementById('checks').innerHTML = equipmentChecks(f.equipment);
  });

  document.getElementById('create').onclick = async () => {
    const v = k => document.getElementById(k).value.trim();
    const name = v('fname');
    if (!name) return toast('施設名を入れてください');
    const eq = checkedEquipment();
    if (!eq.length) return toast('点検する設備にチェックを入れてください');
    // 施設名ごとに設備の選び方を覚えておく（次回の入力が楽になる）
    const fac = facilities.find(x => x.name === name) || { id: newId(), name };
    fac.equipment = eq;
    await DB.put('facilities', fac);
    const insp = {
      id: newId(), facilityId: fac.id, createdAt: Date.now(), updatedAt: Date.now(),
      cover: { title: v('title'), property: name, work: v('work'), start: v('start'), end: v('end') },
      sections: EQUIPMENT_TEMPLATES.filter(t => eq.includes(t.key)).map(t => newSection(t.key, t.name)),
    };
    await DB.put('inspections', insp);
    go('#/insp/' + insp.id);
  };
}

// ---- 点検（写真を撮る画面） ----
let current = null;
let saveTimer = null;
function saveSoon() {
  current.updatedAt = Date.now();
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => DB.put('inspections', current), 400);
}
async function saveNow() {
  clearTimeout(saveTimer);
  current.updatedAt = Date.now();
  await DB.put('inspections', current);
}

async function slotHtml(sec, slot, no) {
  const url = slot.photoId ? await thumbUrl(slot.photoId) : '';
  return `<div class="slot" data-sec="${sec.id}" data-slot="${slot.id}">
    <button class="photo ${url ? '' : 'empty'}" data-act="photo">
      ${url ? `<img src="${url}" alt="">` : '<span>📷<br>撮影・選択</span>'}
    </button>
    <div class="slot-body">
      <div class="slot-no">${no ? '№ ' + no : '（写真なし）'}</div>
      <textarea data-act="lines" rows="5" placeholder="説明（1行＝説明欄の1段、9段まで）">${esc(slot.lines.join('\n'))}</textarea>
      <div class="slot-tools">
        <button data-act="up" title="上へ">↑</button>
        <button data-act="down" title="下へ">↓</button>
        ${slot.photoId ? '<button data-act="unphoto">写真を外す</button>' : ''}
        <button data-act="delslot" class="danger-text">枠を削除</button>
      </div>
    </div></div>`;
}

async function viewInspection(id) {
  current = await DB.get('inspections', id);
  if (!current) return go('#/');
  await renderInspection();
}

async function renderInspection() {
  const c = current.cover;
  let no = 0;
  let body = '';
  for (const sec of current.sections) {
    let slots = '';
    for (const slot of sec.slots) slots += await slotHtml(sec, slot, slot.photoId ? ++no : 0);
    body += `<section data-sec="${sec.id}">
      <div class="sec-head"><h2>${esc(sec.name)}</h2>
        <button class="small danger-text" data-act="delsec">設備ごと外す</button></div>
      ${slots}
      <div class="sec-tools">
        <button data-act="addslot">＋ 枠を追加</button>
        <button data-act="addmulti">＋ 写真をまとめて追加</button>
      </div></section>`;
  }
  const used = EQUIPMENT_TEMPLATES.filter(t => !current.sections.some(s => s.key === t.key));
  $app.innerHTML = `
    <header><a class="back" href="#/">‹ 一覧</a><h1>${esc(c.property)}</h1></header>
    <main class="insp">
      <details class="cover">
        <summary>表紙：${esc(c.title)}／${esc(c.work)}／${esc(c.start)}${c.end && c.end !== c.start ? '〜' + esc(c.end) : ''}</summary>
        <label class="field">表題<input data-cover="title" value="${esc(c.title)}"></label>
        <label class="field">物件名<input data-cover="property" value="${esc(c.property)}"></label>
        <label class="field">点検名<input data-cover="work" value="${esc(c.work)}"></label>
        <div class="row2">
          <label class="field">点検日<input type="date" data-cover="start" value="${esc(c.start)}"></label>
          <label class="field">終了日<input type="date" data-cover="end" value="${esc(c.end)}"></label>
        </div>
      </details>
      ${body}
      <div class="add-eq">
        <select id="addeq">
          <option value="">＋ 設備を追加…</option>
          ${used.map(t => `<option value="${t.key}">${esc(t.name)}</option>`).join('')}
          <option value="__free">その他（名前を入力）</option>
        </select>
      </div>
      <button class="danger" id="delinsp">この点検を削除</button>
    </main>
    <footer class="bar">
      <span>写真 ${no} 枚・${Math.max(1, Math.ceil(no / 3))} ページ</span>
      <button class="primary" id="export">Excel・PDFを作る</button>
    </footer>`;
}

function findSlot(el) {
  const sEl = el.closest('[data-slot]');
  const secEl = el.closest('[data-sec]');
  const sec = current.sections.find(s => s.id === secEl?.dataset.sec);
  const slot = sec && sEl ? sec.slots.find(x => x.id === sEl.dataset.slot) : null;
  return { sec, slot };
}

// 点検画面の操作（画面全体で受ける）
$app.addEventListener('click', async e => {
  if (!current || !location.hash.startsWith('#/insp/')) return;
  const btn = e.target.closest('[data-act], #export, #delinsp');
  if (!btn) return;
  if (btn.id === 'export') return exportExcel();
  if (btn.id === 'delinsp') {
    if (!confirm('この点検と、撮った写真を削除しますか？（元に戻せません）')) return;
    for (const s of current.sections) for (const x of s.slots) if (x.photoId) await DB.del('photos', x.photoId);
    await DB.del('inspections', current.id);
    current = null;
    return go('#/');
  }
  const act = btn.dataset.act;
  const { sec, slot } = findSlot(btn);
  if (!sec) return;
  const i = slot ? sec.slots.indexOf(slot) : -1;
  switch (act) {
    case 'photo': {
      // 確認ダイアログを先に出すと、iPhone では写真の選択画面が開かなくなるので出さない。
      // 選択画面で「キャンセル」すれば、今の写真のまま。
      const [file] = await pickFiles(false);
      if (!file) return;
      const old = slot.photoId;
      busy('写真を取り込み中…');
      try {
        slot.photoId = await savePhoto(file);
      } catch (err) {
        busy();
        alert('写真を取り込めませんでした：' + err.message);
        return;
      }
      busy();
      if (old) await DB.del('photos', old);
      break;
    }
    case 'unphoto':
      if (!confirm('この枠から写真を外しますか？')) return;
      await DB.del('photos', slot.photoId);
      slot.photoId = null;
      break;
    case 'up':
      if (i > 0) [sec.slots[i - 1], sec.slots[i]] = [sec.slots[i], sec.slots[i - 1]];
      break;
    case 'down':
      if (i < sec.slots.length - 1) [sec.slots[i + 1], sec.slots[i]] = [sec.slots[i], sec.slots[i + 1]];
      break;
    case 'delslot':
      if (!confirm('この枠を削除しますか？')) return;
      if (slot.photoId) await DB.del('photos', slot.photoId);
      sec.slots.splice(i, 1);
      break;
    case 'addslot':
      sec.slots.push({ id: newId(), lines: captionFor(sec.name), photoId: null });
      break;
    case 'addmulti': {
      const files = await pickFiles(true);
      if (!files.length) return;
      let ng = 0;
      for (let k = 0; k < files.length; k++) {
        busy(`写真を取り込み中… ${k + 1} / ${files.length}`);
        try {
          sec.slots.push({ id: newId(), lines: captionFor(sec.name), photoId: await savePhoto(files[k]) });
        } catch (err) {
          ng++;
        }
      }
      busy();
      if (ng) alert(`${ng}枚の写真を取り込めませんでした`);
      break;
    }
    case 'delsec':
      if (!confirm(`「${sec.name}」を写真帳から外しますか？（撮った写真も消えます）`)) return;
      for (const x of sec.slots) if (x.photoId) await DB.del('photos', x.photoId);
      current.sections.splice(current.sections.indexOf(sec), 1);
      break;
    default:
      return;
  }
  const y = window.scrollY;
  await saveNow();
  await renderInspection();
  window.scrollTo(0, y);
});

$app.addEventListener('input', e => {
  if (!current) return;
  const t = e.target;
  if (t.dataset.act === 'lines') {
    const { slot } = findSlot(t);
    let lines = t.value.split('\n');
    if (lines.length > Album.LINES) {
      lines = lines.slice(0, Album.LINES);
      t.value = lines.join('\n');
      toast(`説明は${Album.LINES}段までです`);
    }
    slot.lines = lines;
    saveSoon();
  } else if (t.dataset.cover) {
    current.cover[t.dataset.cover] = t.value;
    saveSoon();
  }
});

$app.addEventListener('change', async e => {
  if (!current || e.target.id !== 'addeq') return;
  const key = e.target.value;
  if (!key) return;
  let sec;
  if (key === '__free') {
    const name = prompt('設備の名前');
    if (!name) { e.target.value = ''; return; }
    sec = newSection('free_' + newId(), name);
  } else {
    const t = findTemplate(key);
    sec = newSection(key, t.name);
  }
  current.sections.push(sec);
  await saveNow();
  await renderInspection();
  document.querySelector(`section[data-sec="${sec.id}"]`)?.scrollIntoView({ behavior: 'smooth' });
});

function blobToDataUrl(blob) {
  return new Promise(resolve => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.readAsDataURL(blob);
  });
}

async function exportExcel() {
  await saveNow();
  const slots = current.sections.flatMap(s => s.slots);
  const withPhoto = slots.filter(s => s.photoId);
  if (!withPhoto.length) return toast('写真が1枚もありません');
  const empty = slots.length - withPhoto.length;
  if (empty && !confirm(`写真の入っていない枠が ${empty} 個あります。その枠は飛ばして作りますか？`)) return;
  const btn = document.getElementById('export');
  btn.disabled = true;
  try {
    busy('Excelを作成中…');
    const photos = [];
    for (const s of withPhoto) {
      const p = await DB.get('photos', s.photoId);
      photos.push({ lines: s.lines, dataUrl: await blobToDataUrl(asBlob(p.full)), w: p.w, h: p.h });
    }
    const c = current.cover;
    const base = `${c.property}_${c.title}_${(c.start || '').replace(/-/g, '')}`.replace(/[\\/:*?"<>|]/g, '_');
    const xlsx = await Album.build(c, photos);
    const pdf = await AlbumPdf.build(c, photos, (n, all) => busy(`PDFを作成中… ${n} / ${all} ページ`));
    busy();
    showExportDone([
      { label: 'Excel（提出用）', file: new File([xlsx], base + '.xlsx', { type: xlsx.type }) },
      { label: 'PDF（iPhoneで確認用）', file: new File([pdf], base + '.pdf', { type: 'application/pdf' }) },
    ]);
  } catch (err) {
    busy();
    console.error(err);
    alert('作成できませんでした：' + err.message);
  } finally {
    btn.disabled = false;
  }
}

// 作ったファイルを送る。iPhoneでは共有ボタンを押した操作の中で共有画面を開く必要があるので、
// 作成後にもう一度ボタンを押してもらう。
function showExportDone(items) {
  const urls = items.map(it => URL.createObjectURL(it.file));
  const canShare = f => navigator.canShare && navigator.canShare({ files: [f] });
  const dlg = document.createElement('div');
  dlg.className = 'modal';
  dlg.innerHTML = `<div class="modal-box">
    <h2>写真帳ができました</h2>
    ${items.map((it, i) => `
      <div class="out">
        <div class="out-label">${esc(it.label)}</div>
        <p class="filename">${esc(it.file.name)}（${Math.round(it.file.size / 1024)}KB）</p>
        <div class="out-btns">
          ${canShare(it.file) ? `<button class="primary" data-share="${i}">共有</button>` : ''}
          <a class="button" href="${urls[i]}" ${it.file.type === 'application/pdf' ? 'target="_blank"' : `download="${esc(it.file.name)}"`}>${it.file.type === 'application/pdf' ? '開く' : 'ダウンロード'}</a>
        </div>
      </div>`).join('')}
    <p class="muted">共有からメール・LINE・「ファイルに保存」を選べます。</p>
    <button id="close">閉じる</button></div>`;
  document.body.appendChild(dlg);
  dlg.querySelectorAll('[data-share]').forEach(b => {
    b.onclick = async () => {
      const f = items[+b.dataset.share].file;
      try { await navigator.share({ files: [f], title: f.name }); } catch (e) { /* 取り消し */ }
    };
  });
  dlg.querySelector('#close').onclick = () => { urls.forEach(u => URL.revokeObjectURL(u)); dlg.remove(); };
}

// ---- 設定 ----
// ---- 使い方（手順書） ----
function viewHelp() {
  $app.innerHTML = `
    <header><a class="back" href="#/">‹ 戻る</a><h1>使い方</h1></header>
    <main class="help">
      <p>消防設備点検の写真帳を、スマートフォンだけで作るアプリです。
      できあがるのは、提出用のExcelと、スマートフォンで確認するためのPDFです。</p>

      <h2>1. はじめに（最初の1回だけ）</h2>
      <p>アプリとして使えるように、ホーム画面に追加します。</p>
      <h3>iPhone</h3>
      <ol>
        <li>Safariでこのページを開く</li>
        <li>画面下の共有ボタン（□に↑）を押す</li>
        <li>「ホーム画面に追加」を押す</li>
      </ol>
      <h3>Android</h3>
      <ol>
        <li>Chromeでこのページを開く</li>
        <li>右上の「︙」を押す</li>
        <li>「ホーム画面に追加」を押す</li>
      </ol>
      <p class="note">以後は、ホーム画面の「点検写真帳」から開いてください。
      ブラウザのまま使うと、しばらく開かなかったときにデータが消えることがあります。</p>

      <h2>2. 写真帳の土台を作る</h2>
      <ol>
        <li>最初の画面で「＋ 新しい点検」を押す</li>
        <li>施設名を入れる（前に使った施設名は候補に出ます）</li>
        <li>点検する消防設備にチェックを入れる</li>
        <li>「この内容で写真帳を作成」を押す</li>
      </ol>
      <p>設備ごとに写真枠が1つずつでき、説明欄に「消火器具　点検」のように入ります。</p>
      <p class="note">前に使った施設名を選ぶと、前回の設備にチェックが入ります。
      表紙の点検名・点検日を変えたいときは、ボタンの下の「表紙の内容」を開きます。</p>

      <h2>3. 写真を入れる</h2>
      <ol>
        <li>写真枠（📷 撮影・選択）を押す</li>
        <li>「写真ライブラリ」から選ぶか、「写真を撮る」で撮影する</li>
      </ol>
      <ul>
        <li><b>写真を差し替える</b>：写真の入った枠をもう一度押して選び直す（やめるときは「キャンセル」）</li>
        <li><b>説明を直す</b>：右の欄をそのまま書き換える（1行が説明欄の1段、9段まで）</li>
        <li><b>同じ設備の写真を増やす</b>：「＋ 枠を追加」、または「＋ 写真をまとめて追加」で何枚も選ぶ</li>
        <li><b>順番を変える</b>：↑ ↓ を押す</li>
        <li><b>設備を足す</b>：画面のいちばん下の「＋ 設備を追加…」から選ぶ</li>
        <li><b>設備を外す</b>：設備名の右の「設備ごと外す」</li>
      </ul>
      <p class="note">入力した内容と写真は、その場で自動的に保存されます。途中で閉じても続きから再開できます。</p>

      <h2>4. Excel・PDFを作って送る</h2>
      <ol>
        <li>画面下の「Excel・PDFを作る」を押す</li>
        <li>できあがった画面で、Excel・PDFそれぞれの「共有」を押す</li>
        <li>メール・LINE・「ファイルに保存」などを選ぶ</li>
      </ol>
      <ul>
        <li><b>Excel（提出用）</b>：A4縦・1ページ写真3枚。パソコンのExcelで開いて提出してください。</li>
        <li><b>PDF（確認用）</b>：Excelと同じ見た目です。スマートフォンで中身を確かめるときに使います。
        （スマートフォンでExcelを開くと、表示が崩れて見えることがありますが、パソコンでは正しく表示されます）</li>
      </ul>
      <p class="note">写真の入っていない枠は飛ばして、№は1から順に振られます。</p>

      <h2>5. 気をつけること</h2>
      <ul>
        <li>写真と入力内容は<b>このスマートフォンの中だけ</b>に保存されます。ほかの人や会社のサーバーには送られません。</li>
        <li>機種変更・ブラウザのデータ消去をすると消えます。<b>点検の日のうちにExcel・PDFを作って送る</b>ようにしてください。</li>
        <li>送ったあとの点検は、点検の画面のいちばん下の「この点検を削除」で消せます（写真も消えて、スマートフォンの容量が空きます）。</li>
        <li>アプリが新しくなったときは、一度閉じて開き直すと反映されます。</li>
      </ul>

      <h2>困ったとき</h2>
      <ul>
        <li><b>写真が入らない</b>：アプリを閉じて開き直し、もう一度その枠を押してください。</li>
        <li><b>設備の一覧に無い設備がある</b>：点検の画面の「＋ 設備を追加…」→「その他（名前を入力）」で追加できます。</li>
        <li><b>共有ボタンが出ない</b>：「ダウンロード」または「開く」から保存してください。</li>
      </ul>
      <p class="muted">版：${APP_VERSION}</p>
    </main>`;
}

async function viewSettings() {
  let persisted = false;
  if (navigator.storage?.persisted) persisted = await navigator.storage.persisted();
  $app.innerHTML = `
    <header><a class="back" href="#/">‹ 戻る</a><h1>設定</h1></header>
    <main>
      <h2>データの保存について</h2>
      <p class="muted">写真と点検の内容は、このiPhoneの中だけに保存されます。
      Safariの「履歴とWebサイトデータを消去」をすると消えるので、Excelを作って送ってから消してください。</p>
      <p class="muted">保存の保護：${persisted ? '有効' : '未設定（ホーム画面に追加すると消えにくくなります）'}</p>
      <p class="muted">版：${APP_VERSION}</p>
    </main>`;
}

// ---- 画面の切り替え ----
async function route() {
  const h = location.hash || '#/';
  current = h.startsWith('#/insp/') ? current : null;
  window.scrollTo(0, 0);
  let m;
  if (h === '#/new') return viewNew();
  if (h === '#/facilities') return viewFacilities();
  if ((m = h.match(/^#\/facility\/(.+)$/))) return viewFacility(m[1]);
  if ((m = h.match(/^#\/insp\/(.+)$/))) return viewInspection(m[1]);
  if (h === '#/settings') return viewSettings();
  if (h === '#/help') return viewHelp();
  return viewHome();
}
window.addEventListener('hashchange', route);
route();

// 保存データを消えにくくする（対応ブラウザのみ）
navigator.storage?.persist?.();
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js');
}
