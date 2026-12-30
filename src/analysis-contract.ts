import { z } from 'zod';
const categories = ['hairstyle', 'outfit', 'grooming'] as const;
export const reviewFocus = ['framing', 'palette', 'routine'] as const;

const fixtureRecommendation = z.strictObject({
  category: z.enum(categories), title: z.string().min(1), step: z.string().min(1),
  source: z.enum(['synthetic-estimate', 'general']),
});

// The model can order approved ideas, not assert measurements or write recommendations.
export const interpretationSchema = z.strictObject({
  focus: z.enum(reviewFocus),
  priority: z.tuple([z.enum(categories), z.enum(categories), z.enum(categories)]),
}).refine(({ priority }) => new Set(priority).size === categories.length);

export const fixtureReportSchema = z.strictObject({
  version: z.literal('visora.hybrid.v1'),
  source: z.literal('synthetic'),
  measurements: z.strictObject({ method: z.literal('fixture-mesh-2d'), ovalToCheek: z.number().positive() }),
  estimates: z.strictObject({ shape: z.enum(['oval', 'round', 'square', 'oblong', 'heart', 'diamond']), color: z.enum(['warm', 'cool', 'neutral']) }),
  interpretation: interpretationSchema,
  recommendations: z.tuple([fixtureRecommendation, fixtureRecommendation, fixtureRecommendation]),
  model: z.literal('cx/gpt-6.2-sol'),
  elapsedMs: z.number().int().nonnegative(),
}).refine(({ recommendations, interpretation }) => recommendations.every((option, i) => option.category === interpretation.priority[i]));
export type FixtureReport = z.infer<typeof fixtureReportSchema>;
