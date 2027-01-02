// 每张图的两句话（大纲第 2 章「首次进入地图给一句可利用的自然规律，击败首领后补一段区域变化，第三次来不再强制读字」）；试验玩法 hall，系统 systems/map-notes.js。
// why 只写原因，「哪几种元素更强、哪几种弱」由系统按 config/stages.js 的 elementBias 现拼，改了倍率字也跟着对。文字 REVIEW
export const MAP_NOTES = {
  meadow: { why: '草原上风没有遮挡', after: '石巨人倒下的地方长出了新草，风又能一路吹过去' },
  marsh: { why: '沼泽到处是水汽', after: '水母沉下去以后水面静了，能看见底下的石路' },
  lava: { why: '地底一直在烧', after: '熔岩魔不再砸地，裂缝慢慢合上，边上搭起了棚子' },
  ice: { why: '冷气在这里散不掉', after: '女巫走后雪停了，冰面上重新有了脚印' },
  storm: { why: '天上全是雷云', after: '君主倒下，雷不再追着人劈，柱子一根根暗了' },
  blight: { why: '林子里毒气沾火就着', after: '毒母没了，孢子落得慢了，树根边冒出绿芽' },
  abyss: { why: '这里的光和影都特别重', after: '眼睛闭上以后，碎石不再往一处飞，看得清远处的路' },
};
export const NOTE_TIMES = 2;  // 头几次进这张图才说
export const NOTE_AT = 3200;  // 开局多少毫秒后说（等关卡名收起来）
