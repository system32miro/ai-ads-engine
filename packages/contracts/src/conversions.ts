import { z } from "zod";

export const PostConversionRequestSchema = z.object({
  conversionId: z.string().min(1),
  clickId: z.string().min(1),
  timestampMs: z.number().int().positive(),
  value: z.number().nonnegative().optional(),
  currency: z.string().min(3).max(3).optional(),
  metadata: z.record(z.unknown()).optional(),
});
export type PostConversionRequest = z.infer<typeof PostConversionRequestSchema>;

export const PostConversionResponseSchema = z.object({
  accepted: z.boolean(),
  attributed: z.boolean(),
});
export type PostConversionResponse = z.infer<typeof PostConversionResponseSchema>;

