// The first eligible option is the conservative fallback. Prefer a contextual
// match, but never use a preference to bypass a lock or a prerequisite.
type Method = {
  name: string;
  action: string;
  prefer?: RegExp;
  avoid?: RegExp;
  requires?: RegExp;
};

type Family = {
  problem: string;
  symptom: RegExp;
  avoid?: RegExp;
  group: "space" | "type" | "colour" | "relation" | "rhythm";
  methods: Method[];
};

const fixedSize = /不(?:能|可|许|要|得)缩|不能变小|保持(?:原有)?(?:大小|尺寸|比例)|必须放大|必须满版|(?:尺寸|大小|比例)(?:锁定|不变)|主体锁定/;
const fixedImage = /不改图|不动底图|图片锁定|照片锁定|只改字|只动文字/;
const fixedColour = /配色锁定|颜色锁定|不改配色|不改颜色|禁止调色|不能调色|保持原色/;
const fixedType = /字位锁定|文字位置不变|不能移动文字|文字层锁定/;
const noText = /无字|不加字|纯图|不要文字|不加文字/;
const noDecoration = /有意留白|刻意留白|(?:不加|不要|禁止|不做|不用|禁用)(?:任何)?(?:装饰|点缀)|不加任何元素/;
const noLine = /(?:不(?:要|加|用|许|能|可|准|得)?|禁止|避免|去掉|禁用|除了|严禁|别用)(?:使用|加|画)?(?:细|短|任何)?线(?:条|段)?/;
const noMask = /不(?:能|许|要|得|可)(?:加色块|遮挡)|禁止遮挡|不加色块|不要色块|禁用色块|禁止色块|不改图|不动底图|只改字/;

// Order expresses priority when several distinct problems are described.
export const layoutFamilies: Family[] = [
  {
    problem: "主体挤占留白", group: "space", avoid: fixedImage,
    symptom: /(?:画面|版面|海报|画幅|主图|封面|排版|这张图)太[满挤]|图片太大|缺少呼吸|没有呼吸感|留白不足|留白不够|没有留白|太拥挤|满版太挤/,
    methods: [
      { name: "缩小图片", action: "等比缩图，对齐版心并给标题留出连续净空，满足商品最低占比。", avoid: fixedSize },
      { name: "偏轴构图", action: "主体尺度不变，向远离文案的一侧平移，保护完整轮廓。", prefer: /左右|偏轴|侧边|尺寸锁定/, avoid: /主体锁定|居中|不能移|位置不变/ },
      { name: "延展背景", action: "跨画幅时只向缺口侧延展原背景，保留主体尺度和透视。", prefer: /横版|竖版|跨幅|扩图|延展/, avoid: /禁止扩图|不扩图|严禁扩图|不许扩图|不能扩图|不准扩图|不延展|不允许扩图/ },
      { name: "精简陪体", action: "仅移走非必要道具，把零碎空隙连成一片，保留全部交付物。", requires: /道具|陪体|摆件|配饰/, avoid: /不可删|不能删|不删|全部保留/ },
      { name: "背景减弱", action: "满版时只降低主体外杂乱纹理的对比，保留边缘和材质。", prefer: /满版|纹理|背景复杂/, avoid: fixedColour },
    ],
  },
  {
    problem: "文字与主体冲突", group: "space",
    symptom: /没(?:有)?(?:地方|位置|空间)(?:放|排|写)(?:文字|字|标题|文案)|无处(?:放|排)(?:文字|字|标题|文案)|文字压脸|没有留字区|标题压脸|文字压图|背景干扰阅读|看不清标题/,
    methods: [
      { name: "局部遮挡", action: "仅在非关键背景铺同源色块承载文字，避开五官、产品与商标。", avoid: noMask },
      { name: "移入净空", action: "将文字移到已有低细节区域，以主体边缘为对齐线，避开平台按钮。", prefer: /净空|不改图|不遮|天空|墙面/, avoid: fixedType },
      { name: "渐变衬底", action: "在文字下方从画边向内渐隐，渐变收在主体轮廓外。", prefer: /渐变|逆光|夜景|电影/, avoid: /不加渐变|禁止渐变|不要渐变|遮挡|不改图|禁止叠加/ },
      { name: "图外题签", action: "有独立边栏或页脚时把文字移到图外，不裁主体。", requires: /边栏|页脚|图外|题签/, avoid: fixedType },
      { name: "语义换行", action: "在词组边界把长标题折进窄空隙，金额与单位不拆开。", requires: /长标题|窄|换行|字太多/, avoid: /单行|不换行|禁止换行/ },
    ],
  },
  {
    problem: "信息分散", group: "type", avoid: fixedType,
    symptom: /信息分散|文字分散|文案分散|文字太散|文字零散|文字散落|信息太散|排版太散|留白破碎|分组混乱/,
    methods: [
      { name: "文字整合", action: "按语义归组并共用对齐轴，组内距小于组间距。" },
      { name: "价签成组", action: "品名和对应价格同排，价格按数位对齐，保留原币种和单位。", requires: /价格|价签|售价|[¥￥]/, avoid: /上下两行|禁止同排/ },
      { name: "双语配对", action: "每组原文紧邻译文，共用起排线并明确主语言。", requires: /双语|译文|中英配对/, avoid: /不分主次/ },
      { name: "边栏索引", action: "把已有次要信息归到同一侧栏，按阅读顺序逐项对齐。", prefer: /场次|编号|索引|日程|目录/ },
      { name: "网格分栏", action: "把信息按阅读顺序分栏，统一列沟与首行基线。", prefer: /多栏|分栏|多款|多个模块|并列|\d+列/ },
    ],
  },
  {
    problem: "文字主次不清", group: "type",
    symptom: /文字太抢|装饰字(?:太)?抢|字都一样亮|字太抢眼|文字没有层次|文字抢戏|字阶混乱|主次不清|字重相同/,
    methods: [
      { name: "文字虚实", action: "只降低装饰字与背景的对比，保留标题、价格和正文的清晰度。", avoid: fixedColour },
      { name: "字重分层", action: "保留主标题字重，次级文字降一档，检查小字号笔画。", prefer: /字重|单色|黑白/, avoid: /字重锁定|不改字重/ },
      { name: "字号分级", action: "保持正文字号，拉开题名和副题之间的字号差。", prefer: /字号|小屏|缩略图/, avoid: /字号锁定|不改字号|字号不变/ },
      { name: "间距分层", action: "把净空集中到标题周围，收拢说明行，保持可读行距。", prefer: /间距|行距|字体锁定/, avoid: fixedType },
      { name: "空心字衬托", action: "仅将大型装饰字改为细描边，实心主标题保持独立。", requires: /大字|巨型|空心|描边/, avoid: /不描边|不加描边/ },
    ],
  },
  {
    problem: "配色抢夺焦点", group: "colour",
    symptom: /颜色太多|颜色过多|色彩太杂|配色太乱|色彩杂乱|颜色太杂|背景抢色|背景色太抢|饱和度太高|配色抢眼/,
    methods: [
      { name: "色彩控制", action: "收敛背景和辅助色，强调色留给焦点，保留商品及品牌原色。", avoid: fixedColour },
      { name: "色块面积调整", action: "保持每个色值不变，缩减最抢眼的辅助色块面积。", prefer: /配色锁定|颜色锁定|色块|不改配色/, avoid: /面积锁定|不改面积/ },
      { name: "明度分层", action: "只拉开背景与主体的明度，保持饱和度和色相。", prefer: /明度|不降饱和|同色系/, avoid: fixedColour },
      { name: "取材配色", action: "从实物或参考图抽取邻近色用于背景，避免猜测精确色号。", prefer: /取色|邻近色|参考图|自然材质/, avoid: fixedColour },
      { name: "强调色归位", action: "多个高亮标记并存时，只让最关键的一处使用强调色。", requires: /多个高亮|按钮|促销|强调色/, avoid: fixedColour },
    ],
  },
  {
    problem: "图文割裂", group: "relation", avoid: fixedType,
    symptom: /图文割裂|图文脱节|图文分离|产品和文字脱节|图文不融合|图文各自|图文关系松散/,
    methods: [
      { name: "产品文字整合", action: "让标题借用产品轮廓的直边或中轴，保留包装原貌。" },
      { name: "轮廓绕排", action: "沿弧形外缘排短标题，字形保持正立且不压轮廓。", prefer: /圆形|弧形|曲线|绕排|圆盘/ },
      { name: "视线引导", action: "沿人物视线或动作方向放置标题，不遮挡面部与手势。", requires: /人物|眼神|视线|手势/ },
      { name: "负形嵌字", action: "让短标题落在主体天然形成的空隙中，四边保留字距。", requires: /负形|镂空|空隙|孔洞/ },
      { name: "字形成物", action: "获准概念化时用标题字形构成部分外形，保留识别锚点和完整原文。", requires: /允许概念化|字形成物|允许用字形|文字构成瓶身/, avoid: /实物保真|包装锁定|不改外形|商品外观|禁止概念化|不允许|禁止用字形/ },
    ],
  },
  {
    problem: "重心和节奏失衡", group: "rhythm", avoid: noDecoration,
    symptom: /(?:画面|版面|海报|封面|这张图)太空|空得发散|(?:画面|版面|排版|构图)缺[少乏]节奏|重心失衡|空白失衡|缺少点缀|需要点缀|太空旷|画面单调|线条点缀|点缀方式|缺乏节奏/,
    methods: [
      { name: "线条点缀", action: "沿对齐轴在偏轻侧用少量短线呼应重心。", avoid: noLine },
      { name: "点阵节奏", action: "用疏密渐变的小点引导视线，在标题前停下，保留完整净空。", prefer: /点阵|科技|数字|电子乐|颗粒/, avoid: /不要点|禁止点|禁用点|不加点|不用点|纯文字/ },
      { name: "几何呼应", action: "复用主体的圆角、圆片或切角作一个小色面，落在偏轻侧。", prefer: /几何|圆形|圆角|建筑|切角/, avoid: /不要几何|禁止几何|不加色块|纯文字/ },
      { name: "自然光影", action: "沿现有光向在边缘投下轻微叶影或窗影，避开文字区。", prefer: /自然|茶|植物|家居|光影|叶影|窗影/, avoid: /纯文字|禁止光影|不加光影|光向锁定|不改图|不要光影|不用光影/ },
      { name: "符号节奏", action: "复用原稿已有的标点、序号或音符作为节拍，不增加文案或新标识。", prefer: /音乐|音符|序号|符号|标点|纯文字.*不用线/, avoid: /不加符号|不要符号|禁用符号|禁止符号|无字/ },
    ],
  },
];

export const layoutRules = [
  "视觉排版诊断。先确定期望阅读顺序与锁定项。用待审稿的具体位置、面积、明暗和间距作证据。商品原照仅作对照。无稿时只根据描述或预防冲突。",
  "先解决辨认和遮挡，再看分组、主次、焦点和节奏。比较不同机制，选择满足目标的最小改动。有独立次因时可配一项互补手法，不同时挤压和填充同一留白。无问题保留。要求发散时给出互斥方向和各自代价，制作只执行选定方向。",
  "沿用上游已选的审美方向、品牌与商品锁定项、字阶、网格和安全区。实测尺寸优先于推测。后续按同一阅读顺序复查，不擅改文案、金额或主体。无字底图只安排净空，文字留给独立图层。",
  ...layoutFamilies.map(f => f.problem + " → " + f.methods.map(m => m.name + "（" + m.action + "）").join("、")),
  "点缀可从品牌图形、材质、光影、行业特征中提取新元素，能解释其与主题及视线的关系才使用。禁止线条时换机制，禁止装饰时不添加。禁止项和保真要求优先于风格偏好。",
].join("\n");

type Choice = { family: Family; method: Method };

export function layoutConstraints(brief: string, context = "") {
  return [brief, context].join("\n").replace(
    /(?:(?:禁忌|避开的处理)[ \t]*[·：:]?[ \t]*)+([^\n·/]+)/g,
    (_, banned: string) => banned.split(/[、,，；;]/).map(item => "禁止" + item.trim()).join("、"),
  );
}

// Match symptoms only in the brief. Brand rules and style may constrain or
// prioritize a method, but must never invent a defect.
export function layoutChoices(brief: string, context = "", explore = false): Choice[] {
  if (/无需修改|保持原样|不改版式|原稿已达标/.test(brief)) return [];
  const constraints = layoutConstraints(brief, context);
  const choices: Choice[] = [];
  const matched = layoutFamilies.filter(f => f.symptom.test(brief));
  const crowded = matched.some(f => f.group === "space");
  // With a fixed subject, solve the text collision before changing the surrounding composition.
  if (fixedSize.test(constraints) && matched[0]?.group === "space" && matched[1]?.group === "space")
    [matched[0], matched[1]] = [matched[1], matched[0]];
  for (const family of matched) {
    const { group, avoid, methods } = family;
    if (avoid?.test(constraints)) continue;
    if (group === "rhythm" && crowded) continue;
    if ((group === "relation" || group === "type") && noText.test(constraints)) continue;
    if (group === "type" && /文字层锁定/.test(constraints)) continue;
    if (group === "space" && choices.length) continue;
    const eligible = methods.filter(m =>
      !m.avoid?.test(constraints) && (!m.requires || m.requires.test(brief)) &&
      !["不要", "不用", "禁止", "禁用", "不使用", "避免"].some(prefix => constraints.includes(prefix + m.name)),
    );
    const preferred = eligible.find(m => brief.includes(m.name)) ??
      eligible.find(m => m.prefer?.test(brief)) ??
      eligible.find(m => m.requires) ??
      eligible.find(m => m.prefer?.test(context)) ?? eligible[0];
    if (!preferred) continue;
    choices.push({ family, method: preferred });
    if (explore) {
      for (const method of eligible) if (method !== preferred) choices.push({ family, method });
      return choices.slice(0, 3);
    }
    if (choices.length === 2 || /只改一处|单点修改|只选一/.test(brief)) break;
  }
  return choices;
}

export function layoutSuggestion(brief: string, context = "") {
  const explore = /发散|多种|备选|替代方案|不同(?:的)?(?:方向|方案)|[三3](?:个|套|种|版)(?:方案|方向|做法|手法)/.test(brief);
  return layoutChoices(brief, context, explore).map(({ method }, i) =>
    (explore ? "备选 " + (i + 1) + "（未看图）" : i ? "配合" : "按描述初选（未看图）") +
    " · " + method.name + "。" + method.action,
  ).join("\n");
}

export const graphicBrief = /海报|主视觉|封面|横幅|主图|首图|电商套图|详情页|宣传单|招贴|图文排版|版式|视觉排版|\b(?:poster|banner)\b/i;

export function wantsLayoutReview(request: string, hasImage = false) {
  const text = request.replace(/@\[[^\]]+\]/g, "").replace(/\s+/g, "");
  if (/节点|连线|整理画布|画布排版|拓扑|只写文案|只写脚本|网页布局|界面布局/.test(text)) return false;
  const symptom = layoutFamilies.some(t => t.symptom.test(text));
  const existing = /(?:这张|这幅|原稿|现有|当前)(?:图|海报|封面|主图|稿件)/.test(text);
  const feedback = (hasImage || existing) && /怎么优化|优化一下|优化这张|如何改进|哪里有问题|哪里需要调整/.test(text) &&
    !/文案|脚本|光线|修图|抠图|分辨率/.test(text);
  if (!feedback && !symptom && !/排版|版式|图文关系|视觉层级|留白|布局/.test(text)) return false;
  const review = /只(?:需|要|做)?(?:评|检查|诊断|分析|建议)|不(?:用|要)?(?:改图|生图|出图)|只给建议/.test(text);
  const production = /生成|制作|新建|视觉提示词设计|生图提示词|改图提示词|设计一|做(?:张|一|个|套|[两二三四五六七八九十0-9]|海报|主图|封面)|出一|出图|生图|改图|重绘|重做|交付|导出|给我一张|再做|再出|(?:视频|广告片|短片)(?!封面)/;
  if (!review && production.test(text)) return false;
  return feedback || symptom || existing || /视觉排版|排版诊断|版式诊断/.test(text) ||
    ((hasImage || graphicBrief.test(text) || /画面|这张图|图片|稿件|排版/.test(text)) &&
      /优化|调整|看看|检查|评审|点评|分析|建议|诊断|改善|怎么|问题|太乱|有点乱|不好|不对|不够|改进/.test(text));
}
