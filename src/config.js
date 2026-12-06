/*
 * 2026 年度存档 — 全局配置
 * 经典脚本（无 module），通过 window.ArchiveConfig 暴露给后续脚本。
 *
 * 话题 ID 来自「年度存档小工具大赏」规则页原文，改动前请先核对规则：
 *   主话题（必带）：#年度存档小工具大赏
 *   子方向话题（6 选 1，本作品选定）：#我的2026存档
 */
(function (global) {
  'use strict';

  var TOPIC_MAIN = { id: '6b09503e000000002200f665', name: '#年度存档小工具大赏' };
  var TOPIC_SUB = { id: '6b0cf892000000002200cea6', name: '#我的2026存档' };

  function pad2(value) {
    return value < 10 ? '0' + value : String(value);
  }

  function todayText() {
    var now = new Date();
    return now.getFullYear() + '.' + pad2(now.getMonth() + 1) + '.' + pad2(now.getDate());
  }

  global.ArchiveConfig = {
    toolName: '2026 年度存档',

    topics: { main: TOPIC_MAIN, sub: TOPIC_SUB },

    /* postNote 的 tags 字段：真实话题 ID，英文逗号分隔（规则页指定格式） */
    tags: TOPIC_MAIN.id + ',' + TOPIC_SUB.id,

    /* 兜底：正文末尾再附一次话题名，防止个别客户端未把 tags 转成原生话题 */
    appendTopicTextToContent: true,

    note: {
      title: '我的2026年度存档',
      titleMax: 20,
      contentMax: 1000
    },

    limits: {
      maxPhotos: 9,
      minPhotos: 1,
      titleMax: 12,
      summaryMax: 40,
      ownerMax: 12,
      dateMax: 12,
      giftMax: 8
    },

    defaults: {
      title: '2026 年度存档',
      summary: '这一年，值得被存档。',
      owner: '',
      date: todayText()
    },

    /* 年度关键词：点选，最多 keywordMax 个，印在海报底部 */
    keywords: [
      '成长', '旅行', '自由', '热爱', '健康', '家人',
      '朋友', '勇敢', '治愈', '突破', '坚持', '收获'
    ],
    keywordMax: 3,

    /*
     * 文案语气：一组语气同时决定标题和一句话，避免两个「选风格 + 换一个」控件重复出现。
     * 选完仍可单独改写标题或一句话。
     */
    copyStyles: [
      {
        id: 'year',
        name: '年度',
        titles: ['2026 年度存档', '我的 2026', '年度回顾', '这一页留给你'],
        summaries: ['这一年有奔赴，也有停留，都是我的来时路。', '有成长，有遗憾，也有值得珍藏的答案。']
      },
      {
        id: 'countdown',
        name: '跨年',
        titles: ['2026 → 2027', '再见 2026', '新年快乐', '新年见'],
        summaries: ['愿新的一年，红火又闪耀。', '把期待装进行囊，明年继续闪闪发光。']
      },
      {
        id: 'warm',
        name: '暖心',
        titles: ['好好吃饭', '谢谢自己', '你很棒', '一直被爱着'],
        summaries: ['谢谢认真生活的自己，也谢谢一路同行的人。', '平凡日子里，藏着很多被爱着的瞬间。']
      },
      {
        id: 'healing',
        name: '治愈',
        titles: ['慢慢来', '一切都会好', '不着急', '会好起来的'],
        summaries: ['慢慢来，走过的每一步都算数。', '那些看似普通的日子，也在悄悄治愈我。']
      },
      {
        id: 'hope',
        name: '期待',
        titles: ['明年继续', '新的开始', '去更远的地方', '继续发光'],
        summaries: ['愿下一程有新风景，也有继续出发的勇气。', '下一年，想去更远的地方，也更喜欢自己。']
      }
    ],

    poster: {
      width: 1080,
      height: 1440,
      jpegQuality: 0.92,
      maxPhotoSide: 1200
    },

    /* 照片贴合调整：缩放范围与步长 */
    adjust: {
      minZoom: 1,
      maxZoom: 2.5,
      zoomStep: 0.1
    },

    /* 导出增强：对比度（>1 更硬朗）与 USM 锐化强度（已前置到单张照片，导出无文字白边） */
    enhance: {
      contrast: 1.08,
      sharpen: 0.35
    },

    /* 一键统一色调滤镜（离线纯像素调色，统一多张手机照氛围） */
    filters: [
      { id: 'none', name: '原图' },
      { id: 'film', name: '复古胶片' },
      { id: 'fuji', name: '富士清冷' },
      { id: 'cream', name: '日系奶油' },
      { id: 'mono', name: '纪实黑白' }
    ],

    /* 明快欢庆和弦配乐库（6 首公有领域中外经典：3 首中国民乐 + 3 首岁末欢快名曲，清亮高八度和弦） */
    tracks: [
      { id: 'snake', name: '金蛇狂舞', src: './golden-snake.mp3' },
      { id: 'clouds', name: '彩云追月', src: './clouds-chasing-moon.mp3' },
      { id: 'jasmine', name: '茉莉花', src: './jasmine-flower.mp3' },
      { id: 'jingle', name: '铃儿响叮当', src: './jingle-bells.mp3' },
      { id: 'merry', name: '圣诞快乐', src: './merry-christmas.mp3' },
      { id: 'newyear', name: '新年好', src: './happy-new-year.mp3' }
    ],

    /* 草稿自动留存键（仅存文案/风格/贴纸等非照片配置，走 9.46+ 容器 Storage） */
    draftKey: 'archive_draft_v1',

    templates: [
      { id: 'dossier', name: '档案袋', short: '档案袋', desc: '纸质档案袋，压边 + 胶带' },
      { id: 'card', name: '档案卡', short: '档案卡', desc: '卡片式，一图到底' },
      { id: 'memoir', name: '回忆录', short: '回忆录', desc: '回忆录，编号 + 横线' }
    ],

    /*
     * 概念主题：爆款小工具的共性是有一句可复述的钩子 + 一个可炫耀的结果。
     * 每个主题自带默认标题 / 结语与专属版式；切换主题时未改过的文字会自动跟着换。
     *
     * tags 字段说明这套海报的底部会印什么：
     *   badge    —— 年度称号（带稀有度的成语标签）
     *   keywords —— 年度关键词（最多 3 个普通词）
     * 称号还额外写进笔记正文并收进图鉴，所以即使海报不印也能抽。
     */
    themes: [
      {
        id: 'compose',
        name: '我由什么构成',
        short: '构成',
        hook: '你的 2026，由什么构成？',
        desc: '九宫格 + 构成词',
        title: '我由什么构成？',
        summary: '这一年，我由这些瞬间构成。',
        tags: ['badge']
      },
      {
        id: 'award',
        name: '给自己颁个奖',
        short: '颁奖',
        hook: '这一年，你值得一个奖',
        desc: '专属奖状 + 奖项',
        title: '年度奖状',
        summary: '',
        tags: ['badge']
      },
      {
        id: 'film',
        name: '年度瞬间胶卷',
        short: '胶卷',
        hook: '把 2026 冲成一卷胶片',
        desc: '胶卷带 + 齿孔帧号',
        title: '2026 年度瞬间',
        summary: '这一年的每一帧，都值得反复看。',
        tags: ['badge']
      },
      {
        id: 'archive',
        name: '年度存档袋',
        short: '存档',
        hook: '把 2026 装进档案袋',
        desc: '档案袋 / 档案卡 / 回忆录',
        title: '2026 年度存档',
        summary: '这一年，值得被存档。',
        tags: ['keywords']
      },
      {
        id: 'letter',
        name: '写给 2027',
        short: '信纸',
        hook: '给明年的自己写一封',
        desc: '信纸 + 横线 + 邮戳',
        title: '致 2027 的我',
        summary: '这一年，谢谢你撑住了。',
        tags: []
      },
      {
        id: 'calendar',
        name: '2026 月历',
        short: '月历',
        hook: '把一年摊成一页日历',
        desc: '十二格月历 + 照片',
        title: '2026 月历',
        summary: '十二个月，都被认真过了一遍。',
        tags: ['keywords']
      },
      {
        id: 'festive',
        name: '跨年闪亮版',
        short: '跨年',
        hook: '和 2027 打个照面',
        desc: '墨绿金箔 + 跨年字样',
        title: '2026 跨年存档',
        summary: '愿新的一年，红火又闪耀。',
        tags: ['badge', 'keywords']
      }
    ],

    /* 「我由什么构成」：每张照片配一个构成词（抽签 / 随机填用） */
    composeWords: [
      '火锅', '通勤', '猫', '加班', '海', '朋友', '音乐', '电影', '跑步', '奶茶',
      '旅行', '书', '游戏', '家人', '摄影', '熬夜', '健身', '露营', '咖啡', '地铁',
      '考试', '搬家', '恋爱', '独处', '工作', '学习', '追星', '做饭', '散步', '发呆'
    ],

    /* 「给自己颁个奖」：奖项名与获奖理由（抽签用） */
    awardNames: [
      '年度最佳干饭人', '年度情绪稳定奖', '年度最努力生活奖', '年度显眼包',
      '年度治愈他人奖', '年度坚持到底奖', '年度快乐发电站', '年度人间清醒奖',
      '年度勇敢出发奖', '年度好好睡觉奖'
    ],

    awardReasons: [
      '在平凡的日子里，也把生活过出了滋味。',
      '这一年没有白过，每一步都算数。',
      '谢谢你没有放弃，也谢谢你一直在笑。',
      '把喜欢的事，做到了自己满意。',
      '在很多个想放弃的瞬间，还是选择了继续。',
      '你比想象中更勇敢，也更值得。'
    ],

    /* 称号（社交货币）：词库见 idioms.js（300 条成语），稀有度按权重随机 */
    badgeRarityWeights: { SSR: 12, SR: 33, R: 55 },
    collectionKey: 'badge_collection_v1',

    /* 抽签动效时长（毫秒） */
    lotteryMs: 1200,

    /* 小红书风贴纸：手绘矢量徽章 + emoji，点一下加到海报上，可拖动/缩放/旋转 */
    vectorStickers: [
      { token: 'V:2026', label: '2026徽章' },
      { token: 'V:NICE', label: 'NICE!' },
      { token: 'V:STAR', label: '闪光星' },
      { token: 'V:TAPE', label: '和纸胶带' }
    ],
    stickers: [
      '🌙', '✨', '🔥', '🫧', '🧸', '🍜', '🌸', '🎧',
      '🛸', '🪩', '🌊', '🍿', '🕊️', '🎈', '🐈', '🧋'
    ],
    stickerSize: 76,
    stickerSlots: [
      { x: 170, y: 320 }, { x: 300, y: 360 }, { x: 430, y: 330 },
      { x: 250, y: 470 }, { x: 390, y: 500 }, { x: 540, y: 380 },
      { x: 200, y: 620 }, { x: 350, y: 660 }, { x: 500, y: 640 }
    ],

    /* 官方《能力清单》标注的最低客户端版本（buildVersion / 1000 取整） */
    clientMin: {
      saveImage: 9420,
      windowInfo: 9490,
      vibrate: 9500,
      pageType: 9430,
      storage: 9460
    }
  };
})(window);
