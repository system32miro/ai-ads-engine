import { z } from "zod";

export const AdTargetTypeSchema = z.literal("Url");
export type AdTargetType = z.infer<typeof AdTargetTypeSchema>;

export const AdTargetSchema = z.object({
  type: AdTargetTypeSchema,
  value: z.string().url(),
});
export type AdTarget = z.infer<typeof AdTargetSchema>;

export const AdvertiserSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).optional(),
  url: z.string().url().optional(),
  faviconUrl: z.string().url().optional(),
});
export type Advertiser = z.infer<typeof AdvertiserSchema>;

export const SearchAdSchema = z.object({
  adInstanceId: z.string().min(1),
  creativeId: z.string().min(1),
  advertiserId: z.string().min(1),
  companyName: z.string().min(1).optional(),
  title: z.string().min(1),
  body: z.string().min(1).optional(),
  imageUrl: z.string().url().optional(),
  faviconUrl: z.string().url().optional(),
  target: AdTargetSchema,
  adDataToken: z.string().min(1),
  advertiser: AdvertiserSchema.optional(),
});
export type SearchAd = z.infer<typeof SearchAdSchema>;

export const SearchAdsCarouselSchema = z.object({
  type: z.literal("SearchAdsCarousel"),
  adsRequestId: z.string().min(1),
  preamble: z.string().min(1),
  ads: z.array(SearchAdSchema).min(1),
  advertiser: AdvertiserSchema.optional(),
});
export type SearchAdsCarousel = z.infer<typeof SearchAdsCarouselSchema>;

export const AdsDebugInfoSchema = z.object({
  type: z.string().min(1),
  data: z.unknown().optional(),
});
export type AdsDebugInfo = z.infer<typeof AdsDebugInfoSchema>;

// Canonical “Bazaar content” shape, inspired by the docs in this repo:
// - `ads_content`: the actual carousel payload
// - `__debug_info`: optional debug metadata
export const BazaarContentSchema = z.object({
  // `null` is allowed only for debugging / audit scenarios where we want to attach
  // `__debug_info` even when no ads are returned.
  ads_content: z.union([SearchAdsCarouselSchema, z.null()]),
  __debug_info: AdsDebugInfoSchema.optional(),
  bazaar_data: z.unknown().optional(),
});
export type BazaarContent = z.infer<typeof BazaarContentSchema>;
