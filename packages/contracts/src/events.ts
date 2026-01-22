import { z } from "zod";

export const AdEventTypeSchema = z.enum(["impression", "click", "conversion"]);
export type AdEventType = z.infer<typeof AdEventTypeSchema>;

export const ClientMetaSchema = z.object({
  platform: z.enum(["web", "ios", "android", "server", "unknown"]).default("unknown"),
  appVersion: z.string().min(1).optional(),
  sdkVersion: z.string().min(1).optional(),
});
export type ClientMeta = z.infer<typeof ClientMetaSchema>;

export const BaseAdEventSchema = z.object({
  type: AdEventTypeSchema,
  timestampMs: z.number().int().positive(),
  adDataToken: z.string().min(1),
  client: ClientMetaSchema.optional(),
  requestId: z.string().min(1).optional(),
  adUnitId: z.string().min(1).optional(),
  adsRequestId: z.string().min(1).optional(),
  adInstanceId: z.string().min(1).optional(),
});

export const ImpressionEventSchema = BaseAdEventSchema.extend({
  type: z.literal("impression"),
  impressionId: z.string().min(1),
  viewabilityMs: z.number().int().min(0).optional(),
});
export type ImpressionEvent = z.infer<typeof ImpressionEventSchema>;

export const ClickEventSchema = BaseAdEventSchema.extend({
  type: z.literal("click"),
  clickId: z.string().min(1),
  impressionId: z.string().min(1).optional(),
});
export type ClickEvent = z.infer<typeof ClickEventSchema>;

export const ConversionEventSchema = BaseAdEventSchema.extend({
  type: z.literal("conversion"),
  conversionId: z.string().min(1),
  clickId: z.string().min(1).optional(),
  value: z.number().nonnegative().optional(),
  currency: z.string().min(3).max(3).optional(),
});
export type ConversionEvent = z.infer<typeof ConversionEventSchema>;

export const AdEventSchema = z.discriminatedUnion("type", [
  ImpressionEventSchema,
  ClickEventSchema,
  ConversionEventSchema,
]);
export type AdEvent = z.infer<typeof AdEventSchema>;

export const IngestEventsRequestSchema = z.object({
  events: z.array(AdEventSchema).min(1),
});
export type IngestEventsRequest = z.infer<typeof IngestEventsRequestSchema>;

export const IngestEventsResponseSchema = z.object({
  accepted: z.number().int().min(0),
});
export type IngestEventsResponse = z.infer<typeof IngestEventsResponseSchema>;

