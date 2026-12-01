import { expect, test } from "vitest"
import {
  getDiscoverySearchAliases,
  getDiscoverySearchPriority,
  isDiscoveryProviderVisible,
} from "./connections-discovery.ts"

test("keeps existing official connections and business providers visible", () => {
  expect(isDiscoveryProviderVisible("instagram", false)).toBe(false)
  expect(isDiscoveryProviderVisible("bilibili", false)).toBe(false)
  expect(isDiscoveryProviderVisible("instagram", true)).toBe(true)
  expect(isDiscoveryProviderVisible("quickbooks", false)).toBe(true)
})
test("maps public research only to verified services", () => {
  expect(getDiscoverySearchAliases("tikhub")).toContain("instagram")
  expect(getDiscoverySearchAliases("aisa")).toContain("instagram")
  expect(getDiscoverySearchPriority("aisa", " Reddit ")).toBeLessThan(getDiscoverySearchPriority("reddit", "reddit"))
  expect(getDiscoverySearchPriority("tikhub", "TikTok Ads")).toBe(
    getDiscoverySearchPriority("tiktok_business", "TikTok Ads"),
  )
  expect(getDiscoverySearchPriority("tikhub", "")).toBe(getDiscoverySearchPriority("quickbooks", ""))
})

test.each([
  ["小红书", "justoneapi"],
  ["抖音", "tikhub"],
  ["YouTube", "aisa"],
  ["领英", "justoneapi"],
  ["亚马逊", "keepa"],
  ["天猫", "justoneapi"],
  ["虾皮", "sorftime_mcp"],
  ["TikTok Shop", "aisa"],
])("finds Marketplace research for %s", (query, service) => {
  expect(getDiscoverySearchAliases(service)).toContain(query.toLowerCase())
  expect(getDiscoverySearchPriority(service, query)).toBe(0)
  expect(getDiscoverySearchPriority("quickbooks", query)).toBe(1)
})

test.each(["tiktok", "threads"])("does not recommend publishing-only services for %s research", (query) => {
  expect(getDiscoverySearchAliases("aisa")).not.toContain(query)
  expect(getDiscoverySearchPriority("aisa", query)).toBe(1)
  expect(getDiscoverySearchPriority("tikhub", query)).toBe(0)
})
