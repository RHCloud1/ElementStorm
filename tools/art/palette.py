"""调色板：全项目唯一的颜色来源。运行 build.py 会同时生成 www/src/config/palette.js。

暗黑霓虹风的三层亮度：
  地面（暗、冷、低饱和）< 怪物（近黑剪影 + 冷色描边 + 发光眼睛）< 主角与元素攻击（最亮、最饱和、ADD 发光）
"""

PALETTE = {
    # 背景与地面
    'void':        '#06070d',   # 最深处 / 画面外
    'ground':      '#121426',   # 地面主色
    'groundLight': '#1a1d36',   # 地面亮斑
    'groundLine':  '#22264a',   # 地面裂纹/符文线
    'groundRune':  '#3a3f7a',   # 地面符文（极少量）

    # 怪物
    'enemyBody':   '#0b0a14',   # 剪影主体
    'enemyMid':    '#16132a',   # 剪影内部层次
    'enemyRim':    '#4a4380',   # 冷色描边/轮廓光
    'eyeAcid':     '#b8ff4d',   # 史莱姆眼睛
    'eyeBlood':    '#ff3366',   # 蝙蝠眼睛
    'eyeEmber':    '#ffb347',   # 预留
    'eyeVoid':     '#9d6bff',   # 预留（精英/Boss）
    'eyeTide':     '#4fb4ff',   # 水 Boss（潮渊水母）的发光
    'eyeMagma':    '#ff5a1f',   # 火 Boss（熔岩魔）的熔岩裂缝
    'eyeFrost':    '#8fe3ff',   # 冰原怪（冰狼 / 冰晶怪）
    'eyeToxic':    '#9dff3a',   # 沼泽毒蟾
    'eyeStorm':    '#b7a8ff',   # 雷灵

    # 关卡地面（P3：每关一套；第 1 关用上面的 ground*）
    'marshGround': '#0b1719', 'marshLight': '#11252a', 'marshLine': '#1c3c3c',
    'lavaGround':  '#170c0a', 'lavaLight':  '#22120e', 'lavaLine':  '#ff5a1f',
    'iceGround':   '#0c1824', 'iceLight':   '#15283a', 'iceLine':   '#7cc4e6',
    'stormGround': '#100d1f', 'stormLight': '#191530', 'stormLine': '#6a5cff',
    # 12-13 新关卡：第 6 关 腐毒林地 / 第 7 关 虚空深渊
    'blightGround': '#0c130a', 'blightLight': '#142010', 'blightLine': '#7acc2a',
    'abyssGround':  '#0b0713', 'abyssLight':  '#150e22', 'abyssLine':  '#9b30ff',

    # 主角
    'cloak':       '#2a2650',
    'cloakLight':  '#4a4590',
    'cloakRim':    '#c2bbff',
    'playerEye':   '#fff4d6',

    # 五元素（主色 / 核心高光）
    'fire':        '#ff4a26',   # 红橙，偏红
    'fireCore':    '#ffd0a0',
    'water':       '#3a86ff',   # 中蓝
    'waterCore':   '#cfe2ff',
    'wind':        '#3ee07a',   # 绿
    'windCore':    '#dcffe6',
    'thunder':     '#6a5cff',   # 靛蓝 / 蓝紫
    'thunderCore': '#e2deff',
    'ice':         '#bfe9ff',   # 蓝白
    'iceCore':     '#ffffff',
    'frozen':      '#9fd6ff',

    # 光（激光主武器，黄色）与龙卷风本体（灰白）
    'light':       '#ffd23f',
    'lightCore':   '#fff6cf',
    'gale':        '#e3ebe7',
    # 后续更新的元素（预留）
    'earth':       '#c98a3d',   # 土：琥珀褐
    'earthCore':   '#f2d49a',   # 土的高光（岩石亮面、尘土）
    'earthDark':   '#4a3018',   # 土的暗部
    'poison':      '#6aa61c',   # 毒：深黄绿（用户：深绿 / 深黄绿 / 黑绿）
    'poisonCore':  '#c6e85c',   # 毒的高光（气泡）
    'poisonDark':  '#16260c',   # 毒沼底色（黑绿）
    'voidEl':      '#9b30ff',   # 虚空/暗：深紫（'void' 已是背景色）
    'voidRim':     '#ff3fb0',   # 虚空的品红边
    # 旧的中性"秘法"色（现在不用，保留）
    'arcane':      '#b9a6ff',
    'arcaneCore':  '#f3eeff',   # 冻结时敌人整体填充色（冰雕）

    # 拾取物
    'xp':          '#ff4fd8',   # 经验水晶（洋红，与五元素都不撞色）
    'xpCore':      '#ffd6f6',
    'gold':        '#ffd166',

    # 界面
    'hp':          '#ff3b5c',
    'hpBack':      '#3a1020',
    'uiText':      '#ecebff',
    'uiDim':       '#8b88b0',
    'uiPanel':     '#12111f',
    'uiPanel2':    '#1b1930',
    'uiBorder':    '#2e2b52',
    'uiAccent':    '#ffd27a',
}


def rgb(name):
    h = PALETTE[name].lstrip('#')
    return tuple(int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))
