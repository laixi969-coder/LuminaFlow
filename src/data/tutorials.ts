import type { TutorialItem } from "@/types/studio";

export const TUTORIALS: TutorialItem[] = [
  {
    id: "tut-3c-cg-ad",
    cover: "3c-cg-video",
    title: "AI 电商 3C 产品：一组静态图生成 15 秒 CG 广告实战教程",
    subtitle: "从一张产品白底图出发，通过 3D 导演台定机位、三光源重布光，再串联首尾帧输出电影级 15 秒 CG 广告片。",
    category: "实战案例",
    level: "进阶",
    readMinutes: 8,
    featured: true,
    accentGradient: "linear-gradient(135deg, #0c1018 0%, #1d2a3d 55%, #e5a03b 100%)",
    tags: ["3C数码", "CG广告", "首尾帧运镜", "节点画布"],
    summary:
      "本教程完整演示如何在 LuminaFlow 画布中拆解 3C 数码产品的高级感 CG 广告：先用商品图锁定材质外观，再利用 3D 导演台建立低角度英雄机位，最后用三段 5 秒镜头无缝衔接配音合成 15 秒成片。",
    relatedAppSlug: "director",
    workflowTemplateId: "tpl-3c-cg-video",
    steps: [
      {
        title: "步骤 1：上传商品原图并建立品牌光影基调",
        detail: "在画布中拖入商品高清正视图，关联「品牌套件」锁定主色与禁忌规则，避免生成过程中品牌标识变形或出现廉价促销贴纸。",
        promptExample: "深空灰阳极氧化铝机身，保留产品原始比例与金属倒角，移除杂乱背景，置于纯粹深石墨暗房空间",
      },
      {
        title: "步骤 2：用 3D 导演台确定 3 个核心机位参考帧",
        detail: "分别设定「微距倒角特写（85mm）」、「18° 低角度英雄全景（50mm）」与「俯拍材质细节（35mm）」三组构图，确认构图后再发起渲染。",
        promptExample: "85mm 微距镜头，18° 低角度仰拍，一道冰蓝细窄体积光斜切金属表面拉丝纹理，柔和接触阴影",
      },
      {
        title: "步骤 3：串联图生视频节点并指定单一清晰运镜",
        detail: "每个 5 秒视频节点只描述一种干净的物理运镜（如 Dolly In 缓推或 30° 弧线环绕），切忌在单镜中堆砌过多跳跃动作。",
        promptExample: "基于首帧静帧，镜头极其平稳地缓慢微距前推，机身金属高光沿倒角自然流转，无画面抖动，24fps 电影质感",
      },
      {
        title: "步骤 4：配音与合成节点一键成片",
        detail: "将 3 段视频连入「影片合成」节点，接入低沉克制的科技感解说音频，对齐字幕与氛围电子音效即可导出。",
      },
    ],
  },
  {
    id: "tut-prompt-reverse",
    cover: "cyber-audio",
    title: "AI 提示词实战教程：反着写，画面反而更高级",
    subtitle: "告别堆砌「大师级、8K、超写实」无效修饰词，用负向约束与物理光学语言显著提升商业出图质感。",
    category: "提示词工程",
    level: "入门",
    readMinutes: 6,
    accentGradient: "linear-gradient(135deg, #18181b 0%, #3f3f46 55%, #a1a1aa 100%)",
    tags: ["提示词工程", "高级感", "商业摄影"],
    summary:
      "过度堆砌空洞形容词会让模型陷入「过度锐化、塑料反光、饱和度爆炸」的 AI 味陷阱。通过「减法构图 + 明确物理光源 + 限制色相数量」三步法，可稳定复现杂志级商业质感。",
    relatedAppSlug: "image-generate",
    workflowTemplateId: "tpl-cyber-audio",
    steps: [
      {
        title: "原则 1：用具体布光替代抽象形容词",
        detail: "不要写「绝美光线」，改写为「左侧 45° 柔光箱 5200K 主光 + 右后方弱轮廓硬光 + 干净柔和的台面接触阴影」。",
        promptExample: "左侧 45° 大面积漫反射柔光窗光，5200K 中性自然色温，微弱环境补光保留暗部层次",
      },
      {
        title: "原则 2：明确「画面中不要出现什么」",
        detail: "在品牌套件的「禁忌项」中固化负向规则：禁止过多道具干扰、禁止高饱和霓虹紫、禁止过曝高光溢出。",
      },
      {
        title: "原则 3：单变量迭代诊断",
        detail: "当首轮出图接近预期但光影偏平，仅修改光影或焦段一个维度，保持主体描述与构图句式不变，避免「抽盲盒」。",
      },
    ],
  },
  {
    id: "tut-lighting-3d",
    cover: "lighting-set",
    title: "用光塑造画面：三光源球面布光的三个核心维度",
    subtitle: "掌握主光方位、色温冷暖对比与轮廓光分离背景，不换构图直接把普通实拍图变成商业大片。",
    category: "电商视觉",
    level: "入门",
    readMinutes: 5,
    accentGradient: "linear-gradient(135deg, #271b0d 0%, #784817 55%, #f59e0b 100%)",
    tags: ["灯光控制", "布光", "重打光"],
    summary:
      "决定商拍图「贵不贵」的核心不是背景有多复杂，而是光线在物体材质上的过渡。借助「灯光控制」三光源球面舞台，无需重拍即可快速验证多套布光方案。",
    relatedAppSlug: "lighting",
    workflowTemplateId: "tpl-lipstick-gold",
    steps: [
      {
        title: "维度 1：主光（Key Light）定立体感",
        detail: "将主光置于主体前侧上方 35°–50° 位置，形成清晰明暗交界线；切忌正前方平打导致画面发平。",
      },
      {
        title: "维度 2：辅光（Fill Light）控暗部情绪",
        detail: "暗调奢品将辅光压低至 20%–35% 强化戏剧反差；日系清透美妆将辅光提升至 60%–75% 消除生硬阴影。",
      },
      {
        title: "维度 3：轮廓光（Rim Light）做冷暖分离",
        detail: "主光用暖调 4200K、轮廓光用冷白 6800K，在瓶身或金属边缘勾出一道细亮边，瞬间让主体从背景跳脱出来。",
      },
    ],
  },
  {
    id: "tut-character-consistency",
    cover: "character-portrait",
    title: "告别 AI 人物「一眼假」：3 个法则打造高一致专属模特",
    subtitle: "只用一张正脸参考照，锁定五官与骨相特征，跨服装、跨场景反复出图不换脸。",
    category: "电商视觉",
    level: "进阶",
    readMinutes: 7,
    accentGradient: "linear-gradient(135deg, #2a1829 0%, #6b2b58 55%, #f472b6 100%)",
    tags: ["专属模特", "角色一致性", "品牌资产"],
    summary:
      "电商服饰与美妆团队最怕每次生图都换一张脸。通过「专属模特」一次产出立绘、面部特写与三视图并一键绑定至「品牌套件」，即可在全站画布与应用中稳定复用。",
    relatedAppSlug: "character",
    workflowTemplateId: "tpl-fashion-runway-video",
    steps: [
      {
        title: "法则 1：先生成三视图资产包再进场景",
        detail: "在「专属模特」应用中勾选「立绘 + 面部特写 + 三视图」，确保正侧脸结构完整锚定。",
      },
      {
        title: "法则 2：保留真实皮肤纹理与自然微瑕疵",
        detail: "提示词中加入「自然皮肤质感、细腻毛孔、真实环境反光」，避免过度磨皮造成的蜡像感。",
        promptExample: "自然日光人像摄影，真实细腻的亚洲女性皮肤纹理，微弱自然眼神光，非磨皮写实胶片感，85mm f/2.0",
      },
      {
        title: "法则 3：绑定品牌套件实现团队共享",
        detail: "点击「存入品牌套件」，团队成员在主页或画布选择该品牌套件后，Agent 会自动锚定同一数字模特形象。",
      },
    ],
  },
  {
    id: "tut-camera-language",
    cover: "camera-lens",
    title: "镜头与视角指南：用电影摄影机语言教会 AI 怎么拍",
    subtitle: "拆解 24mm 广角张力、50mm 纪实视角、85mm 人像压缩与光圈景深在商业视觉中的精准用法。",
    category: "短视频导演",
    level: "入门",
    readMinutes: 6,
    accentGradient: "linear-gradient(135deg, #0f172a 0%, #334155 55%, #38bdf8 100%)",
    tags: ["电影摄影机", "镜头焦段", "视听语言"],
    summary:
      "在「电影摄影机」应用中，不同机身（Arri Alexa / Sony Venice / Red V-Raptor）搭配特定镜头与光圈，可以直接控制色彩科学、暗部宽容度与背景虚化层次。",
    relatedAppSlug: "camera",
    workflowTemplateId: "tpl-outdoor-camping",
    steps: [
      {
        title: "24mm–35mm：强调空间感与环境叙事",
        detail: "适合户外露营、家居大件与汽车展示，配合低角度仰拍能显著放大主体气场。",
      },
      {
        title: "50mm–85mm：黄金商业静物与人像焦段",
        detail: "几乎无透视畸变，搭配 f/2.0–f/2.8 光圈既能完整保留产品清晰度，又能将背景虚化出高级焦外光斑。",
      },
      {
        title: "100mm+ 微距：质地与工艺细节放大镜",
        detail: "适合美妆水滴、手表表盘、针织面料与美食油脂特写，是 3 秒短视频开场钩子的利器。",
      },
    ],
  },
  {
    id: "tut-ecommerce-kit-9",
    cover: "coast-sunglasses",
    title: "电商上新提效 10 倍：1 张商品图一键生成 9 张全套商拍",
    subtitle: "白底主图 + 4 张场景图 + 4 张卖点图文卡全自动协同产出，适配国内及跨境多语言平台。",
    category: "电商视觉",
    level: "入门",
    readMinutes: 5,
    accentGradient: "linear-gradient(135deg, #0d261c 0%, #166534 55%, #4ade80 100%)",
    tags: ["电商套图", "跨境出海", "批量出图"],
    summary:
      "针对新品批量上架痛点，先将商品录入「工作台 → 商品档案」（含 SPU/SKU 与卖点），再进入「电商套图」一键按淘宝、小红书、Amazon 或 TikTok Shop 规范生成多语言整套素材。",
    relatedAppSlug: "ecommerce-kit",
    workflowTemplateId: "tpl-coast-sunglasses",
    steps: [
      {
        title: "步骤 1：建立标准化商品档案",
        detail: "在工作台上传商品清晰实拍图并填写 3 条核心卖点，后续所有应用均可一键引用。",
      },
      {
        title: "步骤 2：勾选套图组合与出海语言",
        detail: "勾选白底主图（1张）、场景图（4张）与卖点图（4张），选择对应平台规范与文案语种（中/英/日/韩）。",
      },
      {
        title: "步骤 3：送入画布局部精修",
        detail: "对最满意的场景图点击「送入画布」，可继续衔接「识别替换填充」或「AI 生成视频」延展动态主图。",
      },
    ],
  },
  {
    id: "tut-apparel-video-remake",
    cover: "fashion-runway-video",
    title: "AI 服装视频复刻实操：三步把爆款走秀搬成自己的商品",
    subtitle: "拆解爆款镜头节奏，用「专属模特 + 角色替换 + 视频做同款」低成本日更短视频素材。",
    category: "实战案例",
    level: "进阶",
    readMinutes: 7,
    accentGradient: "linear-gradient(135deg, #271c15 0%, #7c4a21 55%, #eab308 100%)",
    tags: ["服饰鞋包", "视频做同款", "带货转化"],
    summary:
      "无需外景团队与反复棚拍，通过「视频做同款」锁定高转化镜头的景别切换与节奏，把爆款结构快速套用到自己的当季新款上。",
    relatedAppSlug: "video-remake",
    workflowTemplateId: "tpl-fashion-runway-video",
    steps: [
      {
        title: "步骤 1：挑选同品类高转化视频模板",
        detail: "在模板库筛选「爆款视频」或上传自有参考视频，重点观察前 3 秒钩子与面料展示景别。",
      },
      {
        title: "步骤 2：替换商品图与核心卖点",
        detail: "上传新款服饰平铺/上身图，填入版型、面料与季节卖点，保持模特与光影自然衔接。",
      },
      {
        title: "步骤 3：微调调色与字幕导出",
        detail: "通过「视频调色」套用统一莫兰迪或胶片 LUT，确保品牌账号整体主页调性一致。",
      },
    ],
  },
  {
    id: "tut-lipsync-ugc",
    cover: "beauty-portrait",
    title: "美妆与个护 UGC 口播视频：一张图 + 口播稿自然对口型",
    subtitle: "配合品牌固定数字人像与 AI 帮写种草脚本，批量生产高真实感口播投放素材。",
    category: "短视频导演",
    level: "入门",
    readMinutes: 5,
    accentGradient: "linear-gradient(135deg, #2b1320 0%, #881337 55%, #fb7185 100%)",
    tags: ["对口型", "UGC口播", "短视频投放"],
    summary:
      "在「对口型」应用中，上传授权人像图或轻动作底片，输入 15–30 秒痛点种草文案并选定自然语速，即可快速验证多组不同开场钩子的投流转化率。",
    relatedAppSlug: "lipsync",
    workflowTemplateId: "tpl-beauty-ugc-video",
    steps: [
      {
        title: "步骤 1：准备光线均匀的半身正面人像",
        detail: "正面自然光、嘴部无遮挡的形象图效果最佳；如上传动作视频，则保留原肢体动作仅替换口型。",
      },
      {
        title: "步骤 2：用 3 段式公式撰写口播脚本",
        detail: "痛点提问（3秒）+ 实测对比体验（7秒）+ 行动号召（5秒），控制在 55–75 字以内节奏最干脆。",
        promptExample: "换季上妆总是卡粉斑驳？其实不是粉底的问题！洗完脸先滴两滴这款轻感精华油，三秒吸收不粘枕头，第二天底妆服帖到发光。",
      },
      {
        title: "步骤 3：搭配产品质地空镜混剪",
        detail: "在「编辑视频」时间轴中，于第 4 秒切入产品滴管空镜，口播声轨不断，显著提升完播率。",
      },
    ],
  },
  {
    id: "tut-batch-variables",
    cover: "coffee-capsule",
    title: "批量变量生图实战：一条提示词并发测试 4 套场景与比例",
    subtitle: "用 `{灰岩台面|原木书桌|冰块水面}` 语法结合多比例开关，一轮出图快速赛马选出最佳点击率方案。",
    category: "提示词工程",
    level: "进阶",
    readMinutes: 4,
    accentGradient: "linear-gradient(135deg, #0c1f2e 0%, #0e7490 55%, #22d3ee 100%)",
    tags: ["批量生图", "A/B测试", "效率提升"],
    summary:
      "在「AI 生成图片」、「电影摄影机」与「AI 生成视频」中打开「批量」开关，即可使用花括号变量语法自动展开多组变体并发生成，快速对比材质、场景与画幅表现。",
    relatedAppSlug: "image-generate",
    workflowTemplateId: "tpl-coffee-capsule",
    steps: [
      {
        title: "语法 1：单变量场景对比",
        detail: "固定产品与光影描述，把背景写成 `{微水泥灰台面|深胡桃木吧台|湿润黑色板岩|清晨大理石窗台}`。",
        promptExample: "磨砂黑无线耳机置于 {微水泥灰台面|深胡桃木吧台|湿润黑色板岩|清晨大理石窗台}，45° 柔光主光，85mm 棚拍商业摄影",
      },
      {
        title: "语法 2：多比例同步适配全渠道",
        detail: "批量勾选 `1:1`（电商主图）、`3:4`（小红书封面）与 `9:16`（抖音竖屏），一次出齐多渠道尺寸。",
      },
    ],
  },
  {
    id: "tut-region-inpaint",
    cover: "tea-gift",
    title: "局部精修秘籍：用识别替换填充挽救 90 分废片",
    subtitle: "出图整体很好但局部穿帮或想换道具？用画笔圈出局部，在替换、填充与消除间精准修正。",
    category: "电商视觉",
    level: "入门",
    readMinutes: 4,
    accentGradient: "linear-gradient(135deg, #1b1730 0%, #4338ca 55%, #818cf8 100%)",
    tags: ["识别替换填充", "局部重绘", "精修"],
    summary:
      "成熟团队从不因为局部小瑕疵就整图重抽。将满意构图送入「识别替换填充」，仅涂抹瑕疵或想替换的配饰区域，完整保留原有光影、透视与商品细节。",
    relatedAppSlug: "region",
    workflowTemplateId: "tpl-tea-gift",
    steps: [
      {
        title: "技巧 1：涂抹范围略大于目标边缘 10%",
        detail: "给模型留出阴影与边缘融合缓冲带，避免替换后的物体出现生硬贴图边。",
      },
      {
        title: "技巧 2：描述材质与环境光一致性",
        detail: "提示词只写「局部应该变成什么」，并说明与原图一致的光照方向。",
        promptExample: "替换为一只浅青瓷手工茶杯，杯内有温热清茶，受左侧柔和暖光照射，在白石台面投下柔和淡影",
      },
    ],
  },
  {
    id: "tut-color-grade-lut",
    cover: "edit-suite",
    title: "成片高级感最后一公里：商业短片电影级 LUT 调色法则",
    subtitle: "解决 AI 多镜头拼接色差问题，用统一 LUT 与色温微调让整条片子像同一台摄影机拍出来。",
    category: "短视频导演",
    level: "专家",
    readMinutes: 6,
    accentGradient: "linear-gradient(135deg, #15242b 0%, #1d5b68 55%, #e07a5f 100%)",
    tags: ["视频调色", "LUT", "多镜头统一"],
    summary:
      "AI 分镜逐段生成时最常见的问题是镜头间色温与反差漂移。在「视频调色」中统一套用电影级 LUT 并锁定曝光和色温基线，能立即赋予短片完整的院线影调。",
    relatedAppSlug: "color-grade",
    workflowTemplateId: "tpl-steam-appliance",
    steps: [
      {
        title: "步骤 1：先校曝光与白平衡，再加风格 LUT",
        detail: "先把高光压回不过曝、把中性灰调正，再叠加 60%–80% 强度的风格 LUT，防止肤色发脏。",
      },
      {
        title: "步骤 2：用前后分屏滑块核验肤色与商品本色",
        detail: "电商视频切忌过度调色导致商品偏色，通过实时分屏对比确保商品本体色彩准确。",
      },
    ],
  },
  {
    id: "tut-agent-canvas-sop",
    cover: "storyboard",
    title: "无限节点画布 + Skill 编排：打造团队专属可复用 AI 生产线",
    subtitle: "学会用 / 调用技能规范、@ 引用上游节点与手动确认护栏，让整条视觉流水线沉淀为团队资产。",
    category: "实战案例",
    level: "专家",
    readMinutes: 9,
    accentGradient: "linear-gradient(135deg, #111827 0%, #1e40af 55%, #60a5fa 100%)",
    tags: ["节点画布", "Skill技能", "团队工作流"],
    summary:
      "单次出图靠运气，节点工作流靠体系。在画布中把「商品输入 → 策略文案 → 导演机位 → 首帧打样 → 视频渲染」固化为拓扑结构并点击「存为工作流」，新人也能一键复用团队最高标准。",
    relatedAppSlug: "image-generate",
    workflowTemplateId: "tpl-tiktok-hook-video",
    steps: [
      {
        title: "步骤 1：开启「手动确认」控制算力成本",
        detail: "让 Agent 先免费建好结构节点、分镜表与连线，人工审核文案与提示词无误后，再一键确认触发图像/视频渲染。",
      },
      {
        title: "步骤 2：善用 @ 引用节点做定向修改",
        detail: "在右侧画布助手中输入 `@` 精准选中某个节点，要求助手基于该节点延展下游镜头或重写提示词。",
      },
      {
        title: "步骤 3：将成熟画布存为团队工作流",
        detail: "点击画布顶部「存为工作流」或导出 JSON，沉淀至工作台「工作流」分区供全员反复调用。",
      },
    ],
  },
];
