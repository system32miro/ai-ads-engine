import { z } from "zod";
import { BazaarContentSchema } from "./bazaar.js";

export const UserTierSchema = z.enum([
  "free",
  "go",
  "plus",
  "pro",
  "business",
  "enterprise",
  "unknown",
]);
export type UserTier = z.infer<typeof UserTierSchema>;

export const ConsentSchema = z.object({
  personalization: z.boolean().default(false),
  tracking: z.boolean().default(false),
});
export type Consent = z.infer<typeof ConsentSchema>;

export const GeoSchema = z.object({
  country: z.string().min(2).max(2).optional(),
  region: z.string().min(1).optional(),
  city: z.string().min(1).optional(),
});
export type Geo = z.infer<typeof GeoSchema>;

export const DecideAdsRequestSchema = z.object({
  requestId: z.string().min(1),
  user: z.object({
    stableIdHash: z.string().min(1),
    tier: UserTierSchema,
    locale: z.string().min(2).optional(),
    geo: GeoSchema.optional(),
    consent: ConsentSchema.optional(),
  }),
  context: z.object({
    query: z.string().min(1),
    surface: z.enum(["search", "chat", "browse", "other"]),
    intent: z.string().min(1).optional(),
    categories: z.array(z.string().min(1)).optional(),
  }),
  placement: z.object({
    adUnitId: z.string().min(1),
    format: z.literal("carousel"),
    maxAds: z.number().int().min(1).max(10).default(3),
  }),
});
export type DecideAdsRequest = z.infer<typeof DecideAdsRequestSchema>;

export const DecideAdsResponseSchema = z.object({
  bazaar_content: BazaarContentSchema.nullable(),
});
export type DecideAdsResponse = z.infer<typeof DecideAdsResponseSchema>;
