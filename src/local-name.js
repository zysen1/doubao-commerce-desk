// Only suggest a complete name for unambiguous entries. Never add materials,
// certification, dimensions or performance to an unknown product.
const terms = [
  [/^定制折叠纸盒$/, 'Custom Folding Cartons', 'Individuelle Faltschachteln', 'オーダーメイドの紙製折り箱'],
  [/^折叠纸盒$/, 'Folding Cartons', 'Faltschachteln', '紙製折り箱'],
  [/^(?:包装纸盒|纸盒)$/, 'Paperboard Boxes', 'Kartonschachteln', '紙箱'],
  [/^礼品盒$/, 'Gift Boxes', 'Geschenkboxen', 'ギフトボックス'],
  [/^保温杯$/, 'Insulated Cup', 'Isolierbecher', '保温マグ'],
  [/^(?:运动水壶|运动水杯)$/, 'Sports Water Bottle', 'Sporttrinkflasche', 'スポーツボトル'],
  [/^不锈钢保温杯$/, 'Stainless Steel Insulated Cup', 'Edelstahl-Isolierbecher', 'ステンレス保温マグ'],
  [/^帆布袋$/, 'Canvas Bag', 'Canvas-Tasche', 'キャンバスバッグ'],
  [/^收纳盒$/, 'Storage Box', 'Aufbewahrungsbox', '収納ボックス'],
  [/^桌面收纳盒$/, 'Desk Organizer', 'Schreibtischorganizer', '卓上収納ボックス'],
  [/^手机壳$/, 'Phone Case', 'Handyhülle', 'スマホケース'],
  [/^蓝牙耳机$/, 'Bluetooth Headphones', 'Bluetooth-Kopfhörer', 'Bluetoothヘッドホン'],
  [/^手持风扇$/, 'Handheld Fan', 'Handventilator', 'ハンディファン'],
  [/^宠物梳$/, 'Pet Comb', 'Haustierkamm', 'ペット用コーム'],
]
export function localName(name, market) {
  const i = { US: 1, GB: 1, JP: 3, DE: 2 }[market]
  return i ? terms.find(([re]) => re.test(String(name).trim()))?.[i] || '' : ''
}
export const folding = /折叠纸盒|folding cartons?|Faltschachtel|紙製折り箱/i
