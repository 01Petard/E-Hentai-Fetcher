// [INPUT]: 无外部依赖；配色来自 Chroma Themes 设计建议书与经典主题参考图。
// [OUTPUT]: 提供皮肤元数据（名称、五节点色板、页面底色）与取值校验。
// [POS]: 配色系统的唯一数据源，供设置页预览、主题控制器和预渲染脚本消费。
// [PROTOCOL]: Update this header on change, then check AGENTS.md
export const defaultPalette = 'graphite';

export const paletteOptions = [
  {value: 'classic', label: '经典主题', name: 'Classic', tone: '米色与酒红', light: '#E0DECE', dark: '#21181A', stops: ['#660611', '#985764', '#C5A7A1', '#E0DECE', '#EBE9DD']},
  {value: 'graphite', label: '石墨灰', name: 'Graphite', tone: '中性', light: '#FAFBFC', dark: '#101216', stops: ['#15181D', '#3F4854', '#6B7280', '#AEB6C2', '#F6F7F9']},
  {value: 'midnight-bloom', label: '午夜绽放', name: 'Midnight Bloom', tone: '夜色', light: '#FCFAFB', dark: '#0E0E18', stops: ['#0A0A1F', '#2A1650', '#7B2CBF', '#E05297', '#FFC2E0']},
  {value: 'cotton-candy', label: '棉花糖', name: 'Cotton Candy', tone: '粉彩', light: '#FAFCFC', dark: '#180E13', stops: ['#FFD6EC', '#FFB3DE', '#D6B8FF', '#A9C8FF', '#C9F2FF']},
  {value: 'watermelon', label: '西瓜夏日', name: 'Watermelon', tone: '清透', light: '#FCFAFA', dark: '#180E0E', stops: ['#FFE3E3', '#FF8FA3', '#FF4D6D', '#6FD08C', '#1F7A4C']},
  {value: 'peacock', label: '孔雀翎', name: 'Peacock', tone: '宝石', light: '#FAFCFC', dark: '#0E1815', stops: ['#0B3D2E', '#0F7B6C', '#1C9BB8', '#3E5FD9', '#2A1E7A']},
  {value: 'electric-dream', label: '电子幻梦', name: 'Electric Dream', tone: '霓虹', light: '#FAFCFC', dark: '#0E1817', stops: ['#00F5D4', '#00BBF9', '#4361EE', '#985DE5', '#F15BB5']},
  {value: 'tropical-punch', label: '热带果饮', name: 'Tropical Punch', tone: '高饱和', light: '#FCFCFA', dark: '#18160E', stops: ['#FFE14D', '#FF9F1C', '#FF4F79', '#B5179E', '#5A189A']},
  {value: 'coral-reef', label: '珊瑚海', name: 'Coral Reef', tone: '暖调', light: '#FCFBFA', dark: '#18110E', stops: ['#FFE5D9', '#FFB4A2', '#FF6F61', '#E63E6D', '#681E4F']},
  {value: 'lilac-haze', label: '丁香薄雾', name: 'Lilac Haze', tone: '柔和', light: '#FBFAFC', dark: '#120E18', stops: ['#F6F0FF', '#DCC8FF', '#B49CFF', '#7C6CF2', '#3B2E9E']},
  {value: 'neon-citrus', label: '霓虹柑橘', name: 'Neon Citrus', tone: '霓虹', light: '#FCFCFA', dark: '#17180E', stops: ['#F4FF61', '#B8F94A', '#4FE08A', '#12B5A6', '#0A5C7A']},
  {value: 'aurora-night', label: '极光之夜', name: 'Aurora Night', tone: '夜色', light: '#FAFCFB', dark: '#0E0F18', stops: ['#0B1033', '#3D1E8A', '#2E8BC0', '#4FF0B4', '#D6FFE9']},
];

// 第一代配色已下线：任何未知值（含旧 id）统一回落到石墨灰，避免存档配置报错。
export function normalizePalette(value) {
  return paletteOptions.some(option => option.value === value) ? value : defaultPalette;
}
