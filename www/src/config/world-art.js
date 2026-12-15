// T-034 战场角色新贴图（Codex docs/art/world-01 / world-02，tools/art/world_assets.py 生成 www/assets/world/*.png）。
// 贴图按「显示高度 × 2」打包；运行时缩放 = 显示高度 ÷ 贴图实际高度（约 0.5），再和呼吸、朝向、受击、精英 1.45 倍相乘，不累积。
// 某张没加载到时回退旧贴图（old），缩放 1。
export const WORLD_ART = {
  player: { key: 'w-player', h: 86, old: 'player' },
  slime: { key: 'w-slime', h: 40, old: 'slime' },
  bat: { key: 'w-bat', h: 36, old: 'bat' },
  beetle: { key: 'w-beetle', h: 52, old: 'beetle' },
  riveter: { key: 'w-riveter', h: 46, old: 'beetle' },
  ironclad: { key: 'w-ironclad', h: 60, old: 'beetle' },
  crown: { key: 'w-crown', h: 22, old: null },
};

// 胸口核心相对主角中心的偏移（新图落在菱形扣上）
export const PLAYER_CORE_OFFSET = 14;

export function loadWorldArt(scene) {
  for (const k of Object.keys(WORLD_ART)) scene.load.image(WORLD_ART[k].key, `assets/world/${k}.png`);
}

// 某个敌人类型 / 主角用哪张图、基础缩放多少
export function artFor(scene, id, fallbackKey) {
  const a = WORLD_ART[id];
  if (a && scene.textures.exists(a.key)) {
    const h = scene.textures.get(a.key).getSourceImage().height || a.h * 2;
    return { key: a.key, scale: a.h / h, art: true };
  }
  return { key: fallbackKey, scale: 1, art: false };
}
