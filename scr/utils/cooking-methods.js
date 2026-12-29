'use strict';
// Mỗi công thức thuộc đúng một nhóm. Không phán đoán theo tên khi truy vấn.
const METHODS = Object.freeze([
  {key: 'kho', label: 'Kho'},
  {key: 'chien', label: 'Chiên'},
  {key: 'xao', label: 'Xào'},
  {key: 'nuong', label: 'Nướng'},
  {key: 'goi', label: 'Gỏi/nộm'},
  {key: 'canh', label: 'Canh/súp'},
  {key: 'hap', label: 'Hấp'},
  {key: 'lau', label: 'Lẩu'},
  {key: 'khac', label: 'Cách chế biến khác'}
]);
const KEYS = new Set(METHODS.map(x => x.key));
const validCookingMethod = key => typeof key === 'string' && KEYS.has(key);
const normalize = value => String(value || '').toLowerCase()
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd')
  .replace(/\s+/g, ' ').trim();
// Chỉ dùng để gán nhóm ban đầu cho dữ liệu cũ, sau đó Admin có thể điều chỉnh.
function guessCookingMethod(title) {
  const t=normalize(title);
  if (!t) return 'khac';
  if (/^kho bo chay\b/.test(t)) return 'khac';
  if (/^mien tron chay\b/.test(t)) return 'goi';
  if (/^(banh canh|hu tieu|pho |bun |mien |nui |chao |mi |banh mi |banh cuon|com |xoi )/.test(t)) {
    if (/\b(chien|ran)\b/.test(t)) return 'chien';
    if (/\bxao\b/.test(t)) return 'xao';
    return 'khac';
  }
  if (/\blau\b/.test(t)) return 'lau';
  if (/\b(goi|nom|tron)\b/.test(t)) return 'goi';
  if (/\b(canh|sup|soup)\b/.test(t)) return 'canh';
  if (/\b(hap|chung cach thuy)\b/.test(t)) return 'hap';
  if (/\b(nuong|quay)\b/.test(t)) return 'nuong';
  if (/\b(kho|rim)\b/.test(t)) return 'kho';
  if (/\b(chien|ran)\b/.test(t)) return 'chien';
  if (/\bxao\b/.test(t)) return 'xao';
  return 'khac';
}
module.exports = {METHODS, validCookingMethod, guessCookingMethod};
