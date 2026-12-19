export type VisualTermDomain =
  | "lighting"
  | "surface"
  | "material"
  | "print"
  | "lens"
  | "motion"
  | "composition";

export interface VisualTerm {
  id: string;
  zh: string;
  en: string;
  domain: VisualTermDomain;
  keywords: string[];
}

export interface VisualMethod {
  code: string;
  name: string;
  keywords: string[];
  usage: string;
  check: string;
}

export const READ_IMAGE_BEFORE_TYPE_RULES = [
  "【读图落字四步】看到真实底图后，先标出①主体轮廓（区分禁压区与可穿插边缘）、②明暗交界（连续亮暗面与杂纹）、③负空间（对照真实文案量是否连续够用）、④可依附边线（实物边/光影边/视线/网格轴），再决定标题落位、字色与分行。",
  "【反过拟合约束】借鉴参考图时，除替换主体与文案外，至少主动改变 2 个结构变量（轴线方向、物件节奏、主辅色相或容器形态），保留机制而非照搬骨架。",
  "【三联验收】成稿须核对原尺寸细节、信息流缩略图第一眼入口与去色灰度图视觉重量。",
].join("\n");

// 26 high-leverage composition & image-type mechanisms distilled from visual design craft.
export const VISUAL_METHODS: VisualMethod[] = [
  { code: "A", name: "顺着轮廓排字", keywords: ["顺形", "负空间", "轮廓", "拆字", "人物", "山谷"], usage: "沿手臂、山坡等可见方向线，把短标题拆为两个连读单元落于线两侧空处，说明文字单独对齐。", check: "缩到手机宽度仍按原顺序读出，脸部与轮廓转折清楚。" },
  { code: "B", name: "在明暗空处落字", keywords: ["暗面", "留白", "负空间", "建筑", "克制", "窗影"], usage: "选背景纹理少、亮度稳定的区域定字色，主标题落入净空，辅助信息贴近一条画面边线。", check: "眯眼仍看得见主字，笔画不跨高反差边缘。" },
  { code: "C", name: "让主体压住标题", keywords: ["压字", "遮挡", "穿插", "杂志", "封面", "人像"], usage: "先排完整标题层，再让前景轮廓轻压少量笔画末端，保护首字、关键字腔与五官。", check: "隐藏前景整行字距完整，恢复后仍能认全标题。" },
  { code: "D", name: "把文案变成动作", keywords: ["隐喻", "双关", "概念", "创意", "图形化", "海报"], usage: "从主题提炼一个动词，让字形、标志或道具完成该动作，只保留表达动作必需的形状与痕迹。", check: "盖住说明文案，动作本身仍能让人联想到主题。" },
  { code: "E", name: "用一笔带出方向", keywords: ["书法", "手写", "飞白", "笔触", "东方", "国风"], usage: "选一处起笔或收笔呼应画面主方向，保留笔锋轻重，其余文字收成规整小字。", check: "主笔画可引导视线，题字重心与偏旁可辨。" },
  { code: "F", name: "用高窄字形占位", keywords: ["窄体", "高挑", "细衬线", "英文", "修长", "字形"], usage: "用原生窄长字形建立一条文字带，先校字腔与相邻空隙，再决定延伸笔画。", check: "缩小后相邻竖画仍有间隙，小字未同步变形拉长。" },
  { code: "G", name: "按信息量分栏", keywords: ["网格", "画册", "长图", "分栏", "多信息", "清单", "小红书"], usage: "按阅读顺序给标题、大图、条目分组，同级共用对齐边线，章节之间放大间隔。", check: "文案加长一倍仍能分组，标题和正文不串行。" },
  { code: "H", name: "让两幅图接上", keywords: ["拼接", "切片", "双拼", "跨页", "拼贴", "接缝"], usage: "选一条跨越画框的地平线、身体或透视线对齐，再变化局部比例、色调或媒介。", check: "接缝有明确视觉对应关系，关键信息未被切断。" },
  { code: "I", name: "用有手感的色块分组", keywords: ["套印", "纸感", "手绘", "版画", "亲和", "市集", "小红书"], usage: "用纸色打底，少量独立色块承载不同信息，毛边仅用于插图，时间地点用干净实色。", check: "去掉颗粒纹理后分组与阅读顺序依旧清晰。" },
  { code: "J", name: "让标题和图像呼应颜色", keywords: ["撞色", "高饱和", "跳色", "活力", "促销", "封面"], usage: "用一种醒目主色承担第一眼标题，并在图像细节小面积呼应，其余降彩度。", check: "缩成封面有唯一入口，日期标签不与主标抢层级。" },
  { code: "K", name: "借前景围出开口", keywords: ["框景", "前景遮挡", "门窗", "景深", "树叶", "窥视"], usage: "把门框、植物或暗墙置边缘围出通向主体的开口，前景允许虚化裁切，主体完整。", check: "前后纵深明确，开口未切掉脸、产品或标志。" },
  { code: "L", name: "用小人物交代尺度", keywords: ["大场景", "远景", "尺度", "建筑", "风景", "空灵"], usage: "先立大空间边界，把人物或熟悉小物置于明暗分界处并留一圈安静背景。", check: "人物足够小以衬托空间，同时姿态可辨。" },
  { code: "M", name: "近处放大远处留全", keywords: ["透视", "近大远小", "广角", "大前景", "汽车", "冲击"], usage: "近处主体从边缘切入放大，第二主体在远处保持完整轮廓，沿视线或动作相连。", check: "近景裁切利落，远景识别完整且不与前景尴尬相切。" },
  { code: "N", name: "用机位组织动作", keywords: ["俯拍", "仰拍", "低机位", "动势", "群像", "姿势"], usage: "先定高/低/侧机位拉开肢体和物件重叠，让主动作落在清晰轮廓外沿。", check: "关节自然，透视收束方向与机位一致。" },
  { code: "O", name: "改变一个尺度关系", keywords: ["超现实", "梦境", "合成", "奇观", "巨物", "创意"], usage: "在熟悉场景只改一件事的大小或支撑方式，其余透视与光源完全真实统一。", check: "一眼看懂异常点及主体与场景的物理交互。" },
  { code: "P", name: "让一束光划分空间", keywords: ["侧光", "窗影", "明暗", "戏剧", "暖光", "光影"], usage: "用单一画外光源和遮挡物把亮面投在明确接收面，暗处留给标题，主体仅受关键边缘光。", check: "投影随结构转折，主光方向一致且暗部有层次。" },
  { code: "Q", name: "只让运动部分拖影", keywords: ["速度", "慢门", "运动模糊", "灯轨", "动感", "拖影"], usage: "只把运动层拉出明确方向轨迹，保留一个锐利静止锚点，文字另排清晰层。", check: "能看出运动方向，同时静止核心信息清晰可读。" },
  { code: "R", name: "用反射和雾气拉开远近", keywords: ["倒影", "水面", "薄雾", "氛围", "静谧", "自然"], usage: "用岸线或明暗分界连结实景与倒影，远处降反差，近处留清晰实物边缘。", check: "倒影位置符合物理透视，雾气未冲散视觉中心。" },
  { code: "S", name: "让标志成为空间或支架", keywords: ["标志", "VI", "立体装置", "3D", "品牌", "空间化"], usage: "锁定标志外轮廓与内孔，将其转为折屏、托架等实体，用接触点与落影交代厚度。", check: "正视可认出原标志，斜视能解释承重结构。" },
  { code: "T", name: "只用边光交代材质", keywords: ["金属", "玻璃", "珠宝", "镜面", "光泽", "质感", "产品"], usage: "区分哑面、透光面和反射面，沿倒角保留窄高光，透光区露背景色，接触面加短影。", check: "去色后仍凭亮边宽度和反光变化分辨材质。" },
  { code: "U", name: "靠浅浮雕拉开同色层次", keywords: ["压纹", "浮雕", "同色", "纸雕", "盲压", "包装", "礼盒"], usage: "底面与主体同色系，借微小高度差、斜射光和短投影显出纹样，正文字区保持平整。", check: "无描边也能看出凹凸，纹样不干扰正文识别。" },
  { code: "V", name: "提炼标志的基本笔画", keywords: ["字标", "LOGO", "几何", "负形", "极简", "减笔"], usage: "找最具识别度的转角或开口，用同一粗细逻辑组织其余笔画并验黑白反转。", check: "缩成小图关键空隙清晰，反白后无粘连。" },
  { code: "W", name: "把单元扩展成系列", keywords: ["纹样", "系列", "延展", "辅助图形", "套图", "物料"], usage: "固定单个图形单元的比例、转角和间距，在不同物料只改密度、裁切或明暗。", check: "只看一角即可认出系列归属，主标有独立净空。" },
  { code: "X", name: "让道具说明产品", keywords: ["静物", "产品", "商品", "托举", "道具", "电商", "主图"], usage: "选与产品弧度或成分呼应的道具托举主体，露出接触位置，识别面正对清晰。", check: "着力点真实，标签、瓶口或核心特征无遮挡。" },
  { code: "Y", name: "让文字稳住有纹理的背景", keywords: ["纯文字", "中轴", "质感底", "纸纹", "纹理", "极简"], usage: "标题、副题与日期沿中轴成组，纹理向边角退让，保证文字区明度相对均匀。", check: "最细笔画在真实显示尺寸下不被底纹吞掉。" },
  { code: "Z", name: "让图案进入人物和场景", keywords: ["插画", "花卉", "布料", "装饰", "叙事", "国风"], usage: "用重复纹样连接人物与背景，在轮廓交界改变疏密，在脸部与核心物件周围减密。", check: "先认出人物剪影与表情，再读到图案细节。" },
];

// Curated bilingual visual craft lexicon distilled from Visual Taste Atlas (72 high-frequency terms).
export const VISUAL_TERMS: VisualTerm[] = [
  // Lighting & Optics
  { id: "A001", zh: "伦勃朗光", en: "Rembrandt lighting", domain: "lighting", keywords: ["肖像", "人像", "戏剧", "立体", "侧光", "面部"] },
  { id: "A002", zh: "蝴蝶光", en: "Butterfly lighting", domain: "lighting", keywords: ["美妆", "人像", "肖像", "正面", "经典"] },
  { id: "A003", zh: "轮廓逆光", en: "Rim lighting", domain: "lighting", keywords: ["逆光", "轮廓", "暗底", "剥离", "边缘光", "黑底"] },
  { id: "A004", zh: "明暗对照法", en: "Chiaroscuro", domain: "lighting", keywords: ["深暗", "明暗", "戏剧", "强反差", "暗调", "影调"] },
  { id: "A005", zh: "丁达尔效应", en: "Tyndall effect", domain: "lighting", keywords: ["体积光", "光束", "晨雾", "森林", "尘雾", "氛围"] },
  { id: "A006", zh: "焦散光斑", en: "Caustics", domain: "lighting", keywords: ["玻璃", "水波", "香水", "透明", "折射", "液体", "瓶身"] },
  { id: "A007", zh: "菲涅尔反射", en: "Fresnel reflection", domain: "lighting", keywords: ["曲面", "玻璃", "釉面", "高光", "边缘反射", "瓶身"] },
  { id: "A008", zh: "柔光漫射", en: "Diffused light", domain: "lighting", keywords: ["柔光", "柔和", "阴天", "漫射", "自然光", "清透"] },
  { id: "A009", zh: "硬光剪影", en: "Hard-light silhouette", domain: "lighting", keywords: ["剪影", "硬光", "锐利", "强对比", "日落", "午后"] },
  { id: "A010", zh: "环境光遮蔽", en: "Ambient occlusion", domain: "lighting", keywords: ["接触影", "缝隙", "台面", "立体感", "阴影", "贴地"] },
  { id: "A011", zh: "掠射光显肌理", en: "Raking light", domain: "lighting", keywords: ["肌理", "纹理", "粗糙", "墙面", "石材", "纸张", "浮雕"] },
  { id: "A012", zh: "次表面散射", en: "Subsurface scattering", domain: "lighting", keywords: ["玉石", "皮肤", "水果", "牛奶", "蜡烛", "半透", "花瓣"] },

  // Surface & Metal / Glass
  { id: "A035", zh: "阳极氧化铝", en: "Anodized aluminum", domain: "surface", keywords: ["金属", "数码", "耳机", "手机", "科技", "铝合金", "哑光"] },
  { id: "A036", zh: "拉丝各向异性", en: "Brushed metal anisotropy", domain: "surface", keywords: ["拉丝", "不锈钢", "腕表", "金属", "家电", "工业"] },
  { id: "A037", zh: "CNC 倒角高光", en: "CNC chamfer highlight", domain: "surface", keywords: ["倒角", "切边", "精密", "硬件", "金属", "工业"] },
  { id: "A038", zh: "喷砂微哑", en: "Bead-blasted matte", domain: "surface", keywords: ["喷砂", "磨砂", "哑光", "颗粒", "科技", "机身"] },
  { id: "A039", zh: "PVD 真空镀膜", en: "PVD mirror coating", domain: "surface", keywords: ["镀膜", "镜面", "奢华", "镀金", "腕表", "金属"] },
  { id: "A040", zh: "陶瓷釉面", en: "Ceramic glaze", domain: "surface", keywords: ["陶瓷", "茶具", "茶杯", "器皿", "乌龙", "瓷器", "温润"] },
  { id: "A041", zh: "长虹玻璃", en: "Fluted glass", domain: "surface", keywords: ["长虹", "竖纹玻璃", "隔断", "朦胧", "光影", "玻璃"] },
  { id: "A042", zh: "磨砂半透", en: "Frosted glass", domain: "surface", keywords: ["磨砂玻璃", "雾面", "半透", "护肤", "香水", "瓶身"] },
  { id: "A043", zh: "液态金属", en: "Liquid metal", domain: "surface", keywords: ["液态金属", "水银", "赛博", "先锋", "未来", "银色"] },
  { id: "A044", zh: "亲肤微磨砂", en: "Soft-touch matte finish", domain: "surface", keywords: ["亲肤", "软触", "化妆品", "口红", "机身", "哑光"] },

  // Fabric & Natural Material
  { id: "A505", zh: "真丝缎面", en: "Silk satin", domain: "material", keywords: ["丝绸", "缎面", "服饰", "礼服", "褶皱", "光泽", "面料"] },
  { id: "A506", zh: "天鹅绒", en: "Velvet", domain: "material", keywords: ["丝绒", "绒布", "珠宝", "礼盒", "复古", "暗红"] },
  { id: "A507", zh: "亚麻织物", en: "Linen texture", domain: "material", keywords: ["亚麻", "布艺", "自然", "原木", "家居", "茶席", "素雅"] },
  { id: "A511", zh: "麂皮绒面", en: "Suede leather", domain: "material", keywords: ["麂皮", "皮具", "箱包", "鞋履", "秋冬", "绒面"] },
  { id: "A512", zh: "碳纤维编织", en: "Carbon-fiber weave", domain: "material", keywords: ["碳纤维", "赛车", "运动", "性能", "机能", "户外"] },
  { id: "A514", zh: "欧根纱", en: "Organza", domain: "material", keywords: ["薄纱", "轻盈", "婚纱", "透明", "春夏", "时尚"] },
  { id: "A538", zh: "抛光大理石", en: "Polished marble", domain: "material", keywords: ["大理石", "石材", "展台", "台面", "奢华", "纹路"] },
  { id: "A539", zh: "洞石肌理", en: "Travertine stone", domain: "material", keywords: ["洞石", "侘寂", "极简", "建筑", "台座", "自然"] },
  { id: "A541", zh: "天然板岩", en: "Natural slate", domain: "material", keywords: ["板岩", "青石", "暗色石台", "茶叶", "咖啡", "餐饮"] },
  { id: "A542", zh: "胡桃木纹", en: "Walnut wood grain", domain: "material", keywords: ["胡桃木", "实木", "木桌", "咖啡", "家居", "温暖"] },
  { id: "A545", zh: "竹材肌理", en: "Bamboo grain", domain: "material", keywords: ["竹材", "竹叶", "茶叶", "茶饮", "东方", "中式", "乌龙", "竹影"] },
  { id: "A546", zh: "头层粒面皮", en: "Full-grain leather", domain: "material", keywords: ["皮革", "真皮", "手袋", "沙发", "皮具", "复古"] },
  { id: "A547", zh: "贝母珠光", en: "Mother-of-pearl luster", domain: "material", keywords: ["贝母", "珍珠", "彩妆", "珠宝", "虹彩", "珠光"] },

  // Print & Paper Craft
  { id: "A571", zh: "烫箔工艺", en: "Hot foil stamping", domain: "print", keywords: ["烫金", "烫银", "包装", "礼盒", "请柬", "烫箔"] },
  { id: "A572", zh: "击凸压印", en: "Embossing", domain: "print", keywords: ["击凸", "凸起", "礼盒", "画册", "名片", "包装"] },
  { id: "A573", zh: "压凹工艺", en: "Debossing", domain: "print", keywords: ["压凹", "凹印", "特种纸", "极简", "包装", "封面"] },
  { id: "A574", zh: "特种纸压纹", en: "Textured paper embossing", domain: "print", keywords: ["特种纸", "棉纸", "纸纹", "画册", "手账", "文艺"] },
  { id: "A575", zh: "局部 UV 亮油", en: "Spot UV varnish", domain: "print", keywords: ["局部UV", "亮油", "包装", "哑膜", "质感", "对比"] },
  { id: "A576", zh: "镂空模切", en: "Die-cut window", domain: "print", keywords: ["模切", "镂空", "卡纸", "开窗", "创意包装", "请柬"] },
  { id: "A578", zh: "覆哑膜触感", en: "Matte lamination", domain: "print", keywords: ["哑膜", "包装盒", "画册", "防反光", "柔和"] },
  { id: "A579", zh: "专色印刷", en: "Spot-color printing", domain: "print", keywords: ["专色", "潘通", "品牌色", "瑞士", "海报", "印刷"] },
  { id: "A580", zh: "镭射转印", en: "Holographic foil", domain: "print", keywords: ["镭射", "炫彩", "潮牌", "音乐节", "潮流", "虹彩"] },

  // Lens & Depth
  { id: "A065", zh: "浅景深散景", en: "Shallow depth of field", domain: "lens", keywords: ["浅景深", "虚化", "散景", "特写", "聚焦", "人像"] },
  { id: "A066", zh: "焦外光斑", en: "Bokeh highlights", domain: "lens", keywords: ["夜景", "光斑", "灯光", "氛围", "圣诞", "街拍"] },
  { id: "A067", zh: "移轴微缩", en: "Tilt-shift miniature", domain: "lens", keywords: ["移轴", "微缩", "城市", "建筑", "玩具", "俯拍"] },
  { id: "A068", zh: "变形宽银幕眩光", en: "Anamorphic lens flare", domain: "lens", keywords: ["宽银幕", "眩光", "电影", "车灯", "科幻", "大片"] },
  { id: "A069", zh: "广角透视张力", en: "Wide-angle perspective", domain: "lens", keywords: ["广角", "近大远小", "冲击", "大透视", "汽车", "建筑"] },
  { id: "A070", zh: "长焦空间压缩", en: "Telephoto compression", domain: "lens", keywords: ["长焦", "压缩", "史诗", "山脉", "远景", "街景"] },
  { id: "A072", zh: "微距材质特写", en: "Macro photography", domain: "lens", keywords: ["微距", "细节", "水滴", "护肤", "表盘", "食物", "质感"] },
  { id: "A074", zh: "自然暗角压边", en: "Subtle vignetting", domain: "lens", keywords: ["暗角", "收拢", "胶片", "复古", "居中", "聚焦"] },

  // Motion & Exposure
  { id: "A639", zh: "长曝光丝滑轨迹", en: "Long exposure trails", domain: "motion", keywords: ["长曝光", "流水", "车流", "夜景", "慢门", "轨迹"] },
  { id: "A640", zh: "高速快门定格", en: "High-speed freeze", domain: "motion", keywords: ["高速快门", "飞溅", "水花", "饮品", "冰块", "气泡", "瞬间"] },
  { id: "A641", zh: "追随动感摇拍", en: "Panning motion blur", domain: "motion", keywords: ["追随", "奔跑", "汽车", "骑行", "速度", "运动"] },
  { id: "A643", zh: "受控运动模糊", en: "Intentional motion blur", domain: "motion", keywords: ["运动模糊", "拖影", "动态", "街拍", "情绪", "速度"] },
  { id: "A646", zh: "焦点堆栈全清", en: "Focus stacking", domain: "motion", keywords: ["珠宝", "腕表", "产品", "微距", "全清", "商业静物"] },
  { id: "A648", zh: "偏振消反透视", en: "Polarizing glare control", domain: "motion", keywords: ["偏振", "去反光", "玻璃", "汽车", "水面", "包装清晰"] },

  // Composition & Color Tone
  { id: "A097", zh: "60-30-10 配色法则", en: "60-30-10 color proportion", domain: "composition", keywords: ["配色", "主色", "辅色", "点缀", "平衡", "海报"] },
  { id: "A098", zh: "单光谱克制跳色", en: "Single accent color", domain: "composition", keywords: ["黑白", "跳色", "极简", "焦点", "克制", "高级"] },
  { id: "A101", zh: "低饱和灰调色域", en: "Muted Morandi palette", domain: "composition", keywords: ["低饱和", "莫兰迪", "静谧", "灰调", "家居", "茶饮"] },
  { id: "A102", zh: "青橙冷暖分离", en: "Teal and orange contrast", domain: "composition", keywords: ["冷暖", "夜景", "电影", "暗部偏青", "霓虹", "对比"] },
  { id: "A103", zh: "高调明度键", en: "High-key lighting", domain: "composition", keywords: ["高调", "通透", "浅白", "护肤", "春夏", "清新", "轻盈"] },
  { id: "A104", zh: "低调明度键", en: "Low-key lighting", domain: "composition", keywords: ["低调", "深邃", "暗黑", "奢华", "香水", "威士忌", "暗夜"] },
  { id: "A129", zh: "负空间呼吸留白", en: "Generous negative space", domain: "composition", keywords: ["留白", "负空间", "呼吸感", "极简", "东方", "海报"] },
  { id: "A132", zh: "框景纵深构图", en: "Frame within a frame", domain: "composition", keywords: ["框景", "门窗", "建筑", "纵深", "前景", "空间"] },
  { id: "A133", zh: "纵深引导线", en: "Leading lines", domain: "composition", keywords: ["引导线", "走廊", "街道", "斜线", "透视", "空间"] },
  { id: "A134", zh: "轴线仪式对称", en: "Axial symmetry", domain: "composition", keywords: ["对称", "居中", "仪式", "建筑", "庄重", "旗舰"] },
  { id: "A135", zh: "动态对角线构图", en: "Diagonal composition", domain: "composition", keywords: ["对角线", "张力", "运动", "活力", "促销", "鞋履"] },
  { id: "E005", zh: "四分之三商业视图", en: "Three-quarter hero view", domain: "composition", keywords: ["三视图", "体量", "商品", "主图", "包装", "产品"] },
  { id: "E021", zh: "同轴浮空爆炸拆解", en: "Exploded-view cutaway", domain: "composition", keywords: ["拆解", "爆炸图", "结构", "耳机", "硬件", "内部"] },
  { id: "A713", zh: "图底边界反转", en: "Figure-ground separation", domain: "composition", keywords: ["图底", "负形", "轮廓", "剪影", "标志", "海报"] },
];

function normalizeQuery(text: string): string {
  return text.normalize("NFKC").toLowerCase().trim();
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function containsKeyword(normalizedQuery: string, rawKeyword: string): boolean {
  const kw = normalizeQuery(rawKeyword);
  if (kw.length < 2) return false;
  if (/^[a-z0-9-]+$/.test(kw)) {
    return new RegExp(`(?:^|[^a-z0-9])${escapeRegExp(kw)}(?:$|[^a-z0-9])`, "i").test(normalizedQuery);
  }
  return normalizedQuery.includes(kw);
}

export function matchVisualTerms(
  query: string,
  options?: { limit?: number; isVideo?: boolean },
): VisualTerm[] {
  const limit = Math.max(0, Math.min(12, options?.limit ?? 4));
  if (!limit) return [];
  const normalized = normalizeQuery(query);
  if (normalized.length < 2) return [];

  const explicitlyMentionsPrint = /纸|印刷|烫金|烫银|烫箔|击凸|压凹|压纹|礼盒|包装|画册|名片|请柬|专色|哑膜|uv/.test(normalized);

  const scored: Array<{ score: number; index: number; term: VisualTerm }> = [];
  VISUAL_TERMS.forEach((term, index) => {
    if (options?.isVideo && term.domain === "print" && !explicitlyMentionsPrint) return;
    let score = 0;
    if (containsKeyword(normalized, term.zh)) score += 6;
    if (containsKeyword(normalized, term.en)) score += 6;
    for (const kw of term.keywords) {
      if (containsKeyword(normalized, kw)) score += 3;
    }
    if (score >= 3) {
      scored.push({ score, index, term });
    }
  });

  scored.sort((a, b) => b.score - a.score || a.index - b.index);
  return scored.slice(0, limit).map((item) => item.term);
}

export function matchVisualMethods(
  query: string,
  options?: { limit?: number; excludeCodes?: string[] },
): VisualMethod[] {
  const limit = Math.max(0, Math.min(8, options?.limit ?? 3));
  if (!limit) return [];
  const normalized = normalizeQuery(query);
  if (normalized.length < 2) return [];

  const excluded = new Set((options?.excludeCodes ?? []).map((c) => c.toUpperCase()));
  const scored: Array<{ score: number; index: number; method: VisualMethod }> = [];

  VISUAL_METHODS.forEach((method, index) => {
    if (excluded.has(method.code)) return;
    let score = 0;
    if (containsKeyword(normalized, method.name)) score += 6;
    for (const kw of method.keywords) {
      if (containsKeyword(normalized, kw)) score += 3;
    }
    if (score >= 3) {
      scored.push({ score, index, method });
    }
  });

  scored.sort((a, b) => b.score - a.score || a.index - b.index);
  return scored.slice(0, limit).map((item) => item.method);
}

export function formatVisualCraftHint(
  query: string,
  options?: { isVideo?: boolean; includeMethods?: boolean; termLimit?: number; methodLimit?: number },
): string {
  const terms = matchVisualTerms(query, {
    limit: options?.termLimit ?? 4,
    isVideo: options?.isVideo,
  });
  const methods =
    options?.includeMethods && !options?.isVideo
      ? matchVisualMethods(query, { limit: options?.methodLimit ?? 2 })
      : [];

  const lines: string[] = [];
  if (terms.length) {
    lines.push(
      "可选物理光学与材质术语（按需选用，不强行堆砌）：" +
        terms.map((t) => `${t.zh}（${t.en}）`).join("、") +
        "。",
    );
  }
  if (methods.length) {
    lines.push(
      "可参考构图与图文机制（借鉴时至少改 2 个结构变量）：" +
        methods.map((m) => `${m.name}（${m.usage}）`).join("；"),
    );
  }
  return lines.join("\n");
}
