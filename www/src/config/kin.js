// 元素生态（V3.1 第 11 章「水打熔甲使热壳冷却，火打冰壳留下融水，电打水生群制造短接……每条克制只先改变一次行为」；试验玩法 kin，系统 systems/kin.js）。
// 只改怪的一个行为，不加伤害倍率。大纲说先做前三条，看了再决定要不要倍率。数值 REVIEW。
//   on 哪几种怪 / by 哪种元素打到 / again 同一只隔多久才能再触发一次
export const KIN = {
  douse: { by: 'water', on: ['imp', 'exploder'], again: 3, hold: 3, name: '熄火', css: '#a8e4ff', tip: '水浇灭了它：3 秒里吐不出火球、点不着引信' },
  thaw: { by: 'fire', on: ['wolf', 'crystal'], again: 5, radius: 72, life: 3.5, wet: 3, most: 6, name: '融水', css: '#8fd8ff', tip: '冰怪被火烤出一滩水：走进去的怪会湿一次' },
  short: { by: 'thunder', on: ['leech'], again: 4, reach: 130, most: 5, stun: 0.5, name: '短路', css: '#d6d0ff', tip: '电到水蛭会传给挨着的一群，一起停一下' },
};
// 精英的「元素护盾」（大纲第 11 章：只会这一种元素的人，要看得见原因，也要有办法）：拿被挡的那种元素硬打，打掉最大生命的 wear 这么多，护盾就碎，之后正常掉血
export const WARD_BREAK = { wear: 0.3, css: '#c9a6ff', name: '护盾碎了', tip: (el) => `护盾挡住了${el}：换一种元素打，或者一直打到它碎` };
export const KIN_ELITE = 0.5; // 精英停多久、熄火多久乘几
