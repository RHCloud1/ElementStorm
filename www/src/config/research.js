// 元素研究院（设计指导 v2 §8 / 蓝图 8.1，ES-LAB-01）：每个元素一个研究等级，经验 = 每局这个元素造成的有效伤害（战斗记账按元素汇总）。
// 等级解锁新玩法而不是纯数值：第一批是把五条框架觉醒路线（冰攻 / 水攻 / 风守 / 毒守 / 暗守）在研究到 Lv3 后放进正式卡池。
// 12-24（ES-MAIN-01）：觉醒合成一次、两种开局就都能选，这五条解锁没用了 → old: true 不再显示，只给更新前开的局用。新的解锁内容待定。
// 以后：新融合（PAIRS.reserved）、元素专属遗物、元素试炼……都往 RESEARCH_UNLOCKS 里加。
// 阈值和解锁等级都是试验值（REVIEW）。
import { STORM_ALTS } from './storm.js';

export const RESEARCH_ELEMENTS = ['fire', 'water', 'wind', 'thunder', 'ice', 'poison', 'earth', 'light', 'void'];

// 累计经验阈值：达到 RESEARCH_XP[i] 即 Lv i+1（最高 Lv10）
export const RESEARCH_XP = [20000, 60000, 150000, 320000, 600000, 1000000, 1600000, 2400000, 3500000, 5000000];

// 元素 -> [{ lv, route?, text }]
export const RESEARCH_UNLOCKS = {
  ice: [{ lv: 3, old: true, route: 'ice.offense', text: '觉醒形态 冰 · 攻势（主动「寒潮封界」）' }],
  water: [{ lv: 3, old: true, route: 'water.offense', text: '觉醒形态 水 · 攻势' }],
  wind: [{ lv: 3, old: true, route: 'wind.defense', text: '觉醒形态 风 · 守势（主动「破阵风暴」）' }],
  poison: [{ lv: 3, old: true, route: 'poison.defense', text: '觉醒形态 毒 · 守势' }],
  void: [{ lv: 3, old: true, route: 'void.defense', text: '觉醒形态 暗 · 守势' }],
};

// 研究奖励（T-128，试验玩法 study；设计 V3.1 第 12 章）：每个元素 3 / 6 / 9 级各一档。made = false = 还没做，界面上照实写，不会弹「已解锁」；
// 以后做好了把 made 改成 true，等级早就到了的存档下次进主界面补发一次（systems/research.js claim）。
//   relic：这件遗物要这个元素研究到这一级才会在局内出现（只在同时打开「改名额的遗物」/「元素遗物」时有意义）
const SEAL_TRY = (name) => ({ lv: 3, id: 'seal', made: true, text: `训练场能试刻印「${name}」` });
const RELIC = (id, name) => ({ lv: 3, id, made: true, relic: id, text: `遗物「${name}」会出现` });
export const TITLES = { fire: '焚世者', water: '听潮者', wind: '逐风者', thunder: '掌雷者', ice: '霜语者', poison: '养毒者', earth: '镇岳者', light: '追光者', void: '守夜者' };
//   Lv6 风暴变体（config/storm.js STORM_ALTS，要同时打开「元素风暴」）、Lv9 称号（主界面角色名牌上面）：图鉴「研究」里点开换
const LATER = (el) => [{ lv: 6, id: 'storm', made: true, text: `风暴变体「${STORM_ALTS[el].name}」` }, { lv: 9, id: 'title', made: true, text: `称号「${TITLES[el]}」` }];
export const RESEARCH_GIFTS = {
  fire: [RELIC('blood', '血契'), ...LATER('fire')],
  water: [RELIC('echo', '残响'), ...LATER('water')],
  wind: [RELIC('nomad', '流浪者地图'), ...LATER('wind')],
  poison: [RELIC('parasite', '寄生种子'), ...LATER('poison')],
  light: [RELIC('hunter', '猎王徽记'), ...LATER('light')],
  thunder: [SEAL_TRY('引雷针'), RELIC('coat', '静电外衣'), ...LATER('thunder')],
  ice: [SEAL_TRY('踏霜'), RELIC('hourglass', '逆流沙漏'), ...LATER('ice')],
  void: [SEAL_TRY('归寂'), RELIC('feast', '暴食之口'), ...LATER('void')],
  earth: [RELIC('vow', '独行誓约'), ...LATER('earth')],
};
