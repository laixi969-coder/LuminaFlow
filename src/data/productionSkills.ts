import competitive from "../../docs/lovart-review/01-competitive-brief.json";
import revisions from "../../docs/lovart-review/02-revision-plan.json";
import live from "../../docs/lovart-review/03-live-graphics.json";
import type { SkillDefinition } from "@/types/studio";
import { copy, image, recipe } from "./workflowRecipe";

// These v1 files are also distributed for importing into older workspaces.
function packaged(id: string, file: unknown): SkillDefinition {
  return { ...(file as { skill: SkillDefinition }).skill, id, source: "official", usageCount: 0 };
}
function inspection(
  id: string,
  name: string,
  brief: string,
  steps: string[],
  output: string,
  criteria: string,
): SkillDefinition {
  return {
    ...recipe(
      id,
      name,
      "商业广告",
      "稿件与核对依据",
      brief,
      steps,
      [copy(output, criteria)],
      ["标出图号与对应区域，区分可见事实和待核实项", "缺图或缺资料时仅列待补项，不推断结果"],
    ),
    responseMode: "visual-text",
  };
}

export const productionSkills: SkillDefinition[] = [
  packaged("competitive-brief", competitive),
  packaged("revision-plan", revisions),
  packaged("live-graphics", live),
  inspection(
    "sku-check",
    "商品视觉一致性检查",
    "第一张放商品原图，再加待验收稿。列出 SKU 与不可更改的外观细节。",
    [
      "以第一张为基准，核对各稿件的轮廓、瓶盖、Logo、标签原文和颜色",
      "区分光影变化与实物差异，遮挡或文字不清时标为待核实",
    ],
    "逐稿差异表",
    "按图号列出位置、基准特征、观察到的差异、严重度和最小修复方案。没有基准图不判通过。",
  ),
  inspection(
    "brand-check",
    "品牌视觉巡检",
    "选择品牌套件，附上待审图，注明渠道及各稿件的用途。",
    [
      "从品牌规则中摘取可核对的约束，逐张检查标志、主辅色、字体、禁用项与安全区",
      "交叉比较各稿件的视觉主次，先列影响交付的违规项",
    ],
    "品牌复核单",
    "每条列出依据与修改建议。没有字体元数据或像素取样时不声称精确识别字体与色号。",
  ),
  inspection(
    "approved-guide",
    "定稿反推制作规范",
    "上传已批准的成图，注明品牌、下次会更换的商品和获批理由。",
    ["按构图、光向、产品尺度、字体、留白提取可重复的规律", "分离特定商品细节和跨商品规则"],
    "定稿制作规范",
    "交付锁定项、可替换变量、下一款商品的提示词模板与首张验收清单。",
  ),
  recipe(
    "reference-director",
    "多参考图融合导演",
    "商业广告",
    "参考图用途与目标",
    "添加商品、构图、光线或角色图，并为每张选择用途。写下不可改动项。",
    ["按图号声明用途，商品身份优先", "只取每幅图指定的元素，统一透视与光向"],
    [image("融合试稿", "在同一个场景中呈现主商品，执行各图分工，禁止拼贴和复制参考里的无关文字。")],
    ["核对包装、主体轮廓与背景空间", "光影一致"],
  ),
  recipe(
    "ad-variable",
    "广告创意单变量测试",
    "电商",
    "商品与待测变量",
    "说明商品、渠道、锁定文案、价格和主卖点。测试背景环境，其他条件保持。",
    ["锁定机位、产品占比、镜头、光源与文案位置", "用第一版作为第二版的参考，仅替换环境"],
    [
      image("A · 棚拍", "正面平视，主体居中占高六成，柔和左上侧光，纯色棚拍背景，顶部空白。"),
      {
        ...image("B · 使用场景", "以 A 稿为准保持产品、机位、光向、顶部留白，仅更换为真实使用环境。"),
        usePreviousImage: true,
      },
      copy("测试记录", "记录图号、投放时段、同一受众与预算、点击和购买数据。没有数据不判胜负。"),
    ],
    ["对照唯一变化项", "非目标差异需重新校准"],
  ),
  recipe(
    "package-fold",
    "包装刀版转商品样机",
    "电商",
    "平铺稿与尺寸",
    "上传展开稿图片，写明长宽高、正背面顺序、折线和材质。PDF 请先导出为图片。",
    ["标记正背面、侧面、黏口与上下盖", "先核对平面方向，再按标注制作立体预览"],
    [
      image("六面校对稿", "白底分别呈现六个面的正视图，遵循展开稿相邻关系，保留原始图文。", "4:3"),
      {
        ...image("折叠样机", "按已确认的六面校对稿还原折叠包装，前右上三面可见，柔光棚拍。", "1:1"),
        usePreviousImage: true,
      },
    ],
    ["逐字核对品牌与条码", "仅视觉打样，不能作为印刷文件"],
  ),
  recipe(
    "channel-relayout",
    "跨渠道重新排版",
    "社媒营销",
    "批准的主视觉与文案",
    "提交主稿、已批准文案及平台遮挡信息。",
    ["固定商品、标题与品牌识别", "逐版重排，禁止简单拉伸或裁掉关键信息"],
    [
      image("商品首图", "方图居中展示完整商品，保留品牌和短标题。", "1:1"),
      image("笔记封面", "竖向重排，标题靠上，商品位于画面中下部。"),
      image("竖屏封面", "关键信息避开右侧和下方交互区域，向上延展背景。", "9:16"),
    ],
    ["缩略图可读", "文字与平台控件不重叠"],
  ),
];
