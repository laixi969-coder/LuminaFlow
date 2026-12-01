export const studioImages = {
  "coast-sunglasses": "钛色墨镜架在海岸岩石上，镜片映出碧蓝水光",
  "ice-oral-care": "冰块和水花环绕着一瓶薄荷蓝漱口水",
  "cyber-audio": "深空灰头戴式耳机悬于石台上方，金属边缘映出暖光",
  "night-dashcam": "雨夜车流前的黑色行车记录仪和镀膜镜头",
  "steam-appliance": "暖色侧光下的深灰色蒸汽家电",
  "tiktok-hook-video": "双手拆开胡桃木桌面收纳盒的包装",
  "lipstick-gold": "深红口红、金色管身和黑色缎面",
  "green-cleanser": "浅绿色洁面乳与泡沫置于晨光下的洞石台面",
  "denim-fashion": "水洗靛蓝牛仔布的铜铆钉、斜纹和明线",
  "polo-knit": "奶油色背景上的粉蓝色珠地棉 Polo 衫",
  "outdoor-camping": "晨光穿过松林，照亮营地的橄榄绿帐篷",
  "fitness-sport": "绿色水花围绕深色的运动电解质粉罐",
  "warm-pet": "灰猫蜷睡在奶白色绒面宠物窝里",
  "pet-fountain": "清水从不锈钢宠物饮水机的出水口流入盆中",
  "tea-gift": "竹影下的浅绿茶礼盒、青瓷茶罐和茶杯",
  "coffee-capsule": "深蓝色咖啡胶囊和盛着金色油脂的浓缩咖啡",
  "baby-cream": "柔软棉布上打开的奶黄色婴儿面霜罐",
  "baby-poster": "浅粉色育儿室里的奶粉罐和木制叠圈玩具",
  "office-chair": "落地窗侧光下的深灰色网背人体工学椅",
  "wood-rack": "暖阳洒在摆有书和陶器的实木置物架上",
  "hairdryer-soft": "浅紫色吹风机和随气流扬起的丝带",
  "wallet-leather": "深棕色植鞣皮卡包的皮纹和手工缝线",
  "3c-cg-video": "冰蓝光束下，金属音箱与声学单元悬浮分解",
  "beauty-ugc-video": "一滴琥珀色精华油悬在玻璃滴管尖端",
  "fashion-runway-video": "模特穿着燕麦色大衣走过暖阳下的街角",
  "character-portrait": "暖色棚光下，短发模特侧身看向镜头",
  "director-camera": "片场灯光下的电影摄影机、遮光斗和跟焦器",
  "beauty-portrait": "美妆博主手持精华瓶向镜头展示",
  "edit-suite": "剪辑师在监视器前操作调色台",
  "lighting-set": "柔光箱和轮廓光照亮拍摄台上的琥珀色玻璃瓶",
  "camera-lens": "电影定焦镜头的光学玻璃和对焦环特写",
  "road-still": "一辆银色汽车行驶在海岸公路上",
  storyboard: "导演桌上并排放着同一款音箱的三张分镜照片",
} as const;

export type StudioImageKey = keyof typeof studioImages;

export function studioImageUrl(key: StudioImageKey, thumbnail = false) {
  return `/images/studio/${thumbnail ? "thumbs/" : ""}${key}.webp`;
}
