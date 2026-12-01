// These official connections manage owned accounts, not public-content research.
const hiddenDiscoveryServices = new Set(["instagram", "bilibili"])

// Snapshot of Marketplace-backed platform topics from /public/v1/apps and /public/v1/topics (2026-12-01).
// Keep platform aliases specific; business queries such as "TikTok Ads" must retain their own results.
// AIsa only publishes on TikTok and Threads in these topics, so it is not prioritized for those platform searches.
const researchSearches = [
  { aliases: ["1688", "阿里巴巴"], services: ["linkfox", "sorftime_mcp", "aisa", "justoneapi"] },
  { aliases: ["airbnb", "爱彼迎"], services: ["aisa"] },
  { aliases: ["amazon", "亚马逊"], services: ["keepa", "linkfox", "sellersprite_mcp", "sorftime_mcp", "aisa"] },
  { aliases: ["autohome", "汽车之家"], services: ["redfox"] },
  { aliases: ["baijiahao", "百家号"], services: ["redfox"] },
  { aliases: ["bilibili", "b站", "哔哩哔哩"], services: ["redfox", "tikhub", "aisa"] },
  { aliases: ["dongchedi", "懂车帝"], services: ["redfox"] },
  { aliases: ["douban", "豆瓣"], services: ["aisa"] },
  { aliases: ["douyin", "抖音"], services: ["redfox", "tikhub", "justoneapi"] },
  { aliases: ["ebay"], services: ["linkfox", "aisa"] },
  { aliases: ["etsy"], services: ["linkfox"] },
  { aliases: ["github"], services: ["aisa"] },
  { aliases: ["glassdoor"], services: ["aisa"] },
  { aliases: ["google maps", "googlemaps", "谷歌地图"], services: ["aisa"] },
  { aliases: ["hacker news", "hackernews"], services: ["aisa"] },
  { aliases: ["home depot", "the home depot", "homedepot"], services: ["aisa"] },
  { aliases: ["imdb"], services: ["aisa"] },
  { aliases: ["instagram", "ins", "ig"], services: ["unifapi", "tikhub", "aisa"] },
  { aliases: ["jd", "jd.com", "京东"], services: ["justoneapi"] },
  { aliases: ["kuaishou", "快手"], services: ["redfox", "tikhub"] },
  { aliases: ["lemon8"], services: ["tikhub"] },
  { aliases: ["linkedin", "领英"], services: ["tikhub", "aisa", "justoneapi"] },
  { aliases: ["medium"], services: ["aisa"] },
  { aliases: ["mercado libre", "mercadolibre", "美客多"], services: ["linkfox"] },
  { aliases: ["ozon"], services: ["linkfox"] },
  { aliases: ["pinterest"], services: ["aisa"] },
  { aliases: ["pipixia", "皮皮虾"], services: ["tikhub"] },
  { aliases: ["product hunt", "producthunt"], services: ["aisa"] },
  { aliases: ["reddit"], services: ["tikhub", "aisa"] },
  { aliases: ["shopee", "虾皮"], services: ["sorftime_mcp"] },
  { aliases: ["taobao", "淘宝", "tmall", "天猫"], services: ["justoneapi"] },
  { aliases: ["telegram", "电报"], services: ["tikhub"] },
  { aliases: ["temu"], services: ["sorftime_mcp", "aisa"] },
  { aliases: ["threads"], services: ["tikhub"] },
  { aliases: ["tiktok", "tik tok"], services: ["redfox", "tikhub"] },
  { aliases: ["tiktok shop", "tiktokshop"], services: ["kalodata", "linkfox", "sorftime_mcp", "aisa"] },
  { aliases: ["toutiao", "今日头条", "头条"], services: ["redfox", "tikhub"] },
  { aliases: ["tripadvisor"], services: ["aisa"] },
  { aliases: ["trustpilot"], services: ["aisa"] },
  { aliases: ["walmart", "沃尔玛"], services: ["sorftime_mcp", "aisa"] },
  { aliases: ["wechat", "weixin", "微信", "微信公众号", "公众号"], services: ["redfox", "justoneapi", "tikhub"] },
  { aliases: ["weibo", "微博"], services: ["redfox", "tikhub"] },
  { aliases: ["twitter", "x", "推特"], services: ["aisa", "tikhub", "redfox"] },
  { aliases: ["xianyu", "闲鱼"], services: ["justoneapi"] },
  { aliases: ["xiaohongshu", "小红书", "xhs", "rednote"], services: ["redfox", "tikhub", "justoneapi"] },
  { aliases: ["xigua", "西瓜视频"], services: ["tikhub"] },
  { aliases: ["yelp"], services: ["aisa"] },
  { aliases: ["yiche", "易车"], services: ["redfox"] },
  { aliases: ["youtube", "油管"], services: ["redfox", "tikhub", "aisa"] },
  { aliases: ["zhihu", "知乎"], services: ["redfox", "tikhub"] },
]

export function isDiscoveryProviderVisible(service: string, hasConnection: boolean): boolean {
  return hasConnection || !hiddenDiscoveryServices.has(service)
}

export function getDiscoverySearchAliases(service: string): string[] {
  return researchSearches.filter((search) => search.services.includes(service)).flatMap((search) => search.aliases)
}

export function getDiscoverySearchPriority(service: string, query: string): number {
  const normalizedQuery = query.trim().toLowerCase().replace(/\s+/g, " ")
  const search = researchSearches.find((search) => search.aliases.includes(normalizedQuery))
  // Only bare platform names express this intent; keep explicit business queries unchanged.
  return search?.services.includes(service) ? 0 : 1
}
