// 点検する消防設備の一覧（並びは点検票の総括表の順）。
// 写真帳を作ると、チェックした設備ごとに写真枠が1つでき、説明欄に「○○　点検」が入る。
// 最後の3つ（点検前・点検後・不良）は設備ではない写真用で、写真帳でも設備のあとに並ぶ。
// 設備を足す・消すときは、このファイルを直す。
// key は保存データとの対応に使うので、一度決めたら変えないこと。
const EQUIPMENT_TEMPLATES = [
  { key: 'extinguisher', name: '消火器具' },
  { key: 'indoor_hydrant', name: '屋内消火栓設備' },
  { key: 'sprinkler', name: 'スプリンクラー設備' },
  { key: 'sprinkler_water', name: '特定施設水道連結型スプリンクラー設備' },
  { key: 'mobile_powder', name: '移動式粉末消火設備' },
  { key: 'fire_alarm', name: '自動火災報知設備' },
  { key: 'gas_leak', name: 'ガス漏れ火災警報設備' },
  { key: 'leak_alarm', name: '漏電火災警報器' },
  { key: 'fire_report', name: '火災通報装置' },
  { key: 'emergency_alarm', name: '非常警報設備' },
  { key: 'escape', name: '避難器具' },
  { key: 'exit_light', name: '誘導灯' },
  { key: 'smoke_control', name: '防排煙設備' },
  { key: 'standpipe', name: '連結送水管' },
  { key: 'generator', name: '自家発電設備' },
  { key: 'battery', name: '蓄電池設備' },
  { key: 'hood', name: 'フード消火' },
  // 設備以外の写真。説明欄は「○○　点検」ではなく caption の文字だけを入れる。
  { key: 'before', name: '点検前', caption: '点検前' },
  { key: 'after', name: '点検後', caption: '点検後' },
  { key: 'defect', name: '不良', caption: '不良' },
];

function findTemplate(key) {
  return EQUIPMENT_TEMPLATES.find(t => t.key === key);
}

// 説明欄の初期値（1行）。caption が決めてある項目はその文字だけ、設備は「○○　点検」
function captionFor(name) {
  const t = EQUIPMENT_TEMPLATES.find(t => t.name === name);
  return [t && t.caption ? t.caption : `${name}　点検`];
}

// 設備1つ分の写真帳の区切り
function newSection(key, name) {
  return { id: newId(), key, name, slots: [{ id: newId(), lines: captionFor(name), photoId: null }] };
}
