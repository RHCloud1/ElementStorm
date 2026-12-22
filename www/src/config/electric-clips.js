// 电元素的录音音色（负责人 12-23：合成的像雨点 / 鼓 / 和弦，要像电影里雷神的闪电）。真实放电 + 雷声录音剪成，做法和来源见 tools/audio/electric_clips.py、assets/CREDITS.md。
// [文件, 音量]：音量按响度对齐过，由脚本输出。zap 出手、arc 小火花、thunder 落雷（负责人 12-23 选定：劈裂 + 炸雷）。
/**
 * @module M06
 * @feature ES-AUDIO-06
 * @owner Claude（主要开发者；音色负责人 12-23 选定）
 * @status REVIEW
 * @contract 一次出手一声：ELECTRIC_GAP 秒内的后续弹跳不再出 zap，zap / thunder 刚响过 ARC_AFTER 秒内不出 arc；素材没加载好时用旧合成音
 * @depends systems/sound
 * @verify tools/test/check-electric-audio.mjs
 * @evidence pending
 * @completed pending
 */
export const ELECTRIC_STYLES = { D: '选定：连锁用「劈裂」，落雷用「炸雷」' };
export const ELECTRIC_GAP = { zap: 0.32, arc: 0.16, thunder: 0.3 };
export const ELECTRIC_DUCK = { zap: 0.6, arc: 1, thunder: 0.8 };
export const ARC_AFTER = 0.22;
export const RUMBLE_GAP = 1.2; // 这么多秒内只有第一道落雷带完整雷声（素材 2.4 秒），后面的用短劈裂，免得叠成一片轰隆
export const ELECTRIC_CLIPS = {
  D: {
    zap: [['electric-D-zap0.wav', 0.133], ['electric-D-zap1.wav', 0.131], ['electric-D-zap2.wav', 0.138]],
    arc: [['electric-D-arc0.wav', 0.11], ['electric-D-arc1.wav', 0.111], ['electric-D-arc2.wav', 0.129]],
    thunder: [['electric-D-thunder0.wav', 0.191], ['electric-D-thunder1.wav', 0.178]],
  },
};
