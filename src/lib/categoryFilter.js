// [INPUT]: 接收源站分类位掩码与用户点击的分类位。
// [OUTPUT]: 提供分类清单、掩码归一化与点击切换规则，供搜索框与查询编码共用。
// [POS]: E-Hentai 画廊分类过滤模型。
// [PROTOCOL]: Update this header on change, then check AGENTS.md

export const allCategoryMask = 1023;

/** 与源站首页分类顺序一致；mask 为排除该类型画廊时累加的十进制位掩码。 */
export const galleryCategories = [
  { mask: 2, name: 'Doujinshi', label: 'Doujinshi' },
  { mask: 4, name: 'Manga', label: 'Manga' },
  { mask: 8, name: 'Artist CG', label: 'Artist CG' },
  { mask: 16, name: 'Game CG', label: 'Game CG' },
  { mask: 512, name: 'Western', label: 'Western' },
  { mask: 256, name: 'Non-H', label: 'Non-H' },
  { mask: 32, name: 'Image Set', label: 'Image Set' },
  { mask: 64, name: 'Cosplay', label: 'Cosplay' },
  { mask: 128, name: 'Asian Porn', label: 'Asian Porn' },
  { mask: 1, name: 'Misc', label: 'Misc' },
];

/** 1023 等价于 0（全不过滤），非法值一律回落到 0。 */
export function normalizeCategoryMask(value) {
  const mask = Number(value);
  return Number.isInteger(mask) && mask > 0 && mask < allCategoryMask ? mask : 0;
}

/** 切换单个分类的排除位；全部排除时重置为 0，标签同步回到全启用状态。 */
export function toggleCategoryMask(mask, bit) {
  const next = normalizeCategoryMask(mask) ^ bit;
  return next === allCategoryMask ? 0 : next;
}

/** 反转排除集合：已排除的恢复、未排除的改为排除；全排除仍按规则回落为 0（即未选时反选无效）。 */
export function invertCategoryMask(mask) {
  const next = (~normalizeCategoryMask(mask)) & allCategoryMask;
  return next === allCategoryMask ? 0 : next;
}
