import { z } from 'zod';
import { outfitSchema } from './outfit.ts';

const text = z.string().trim().min(1).max(480);
const title = z.string().trim().min(1).max(90);
const visual = z.strictObject({ title, details: text });
export const styleAdviceSchema = z.strictObject({
  photo: z.strictObject({ contour: z.enum(['round', 'elongated', 'other', 'unclear']), visibleHair: text }),
  interpretation: text,
  hair: z.array(z.strictObject({ id: z.string().regex(/^[a-z][a-z0-9-]{1,39}$/), title, reason: text, barber: text,
    maintenance: z.enum(['low', 'medium', 'high']), styling: text })).min(3).max(5).refine(hair =>
    new Set(hair.map(x => x.id)).size === hair.length && new Set(hair.map(x => x.title.toLowerCase())).size === hair.length, 'Distinct haircuts required'),
  glasses: visual,
  outfit: outfitSchema,
});
export type StyleAdvice = z.infer<typeof styleAdviceSchema>;
export const reportAdviceSchema = styleAdviceSchema.extend({
  guidance: z.strictObject({ grooming: text, color: text, plan: z.tuple([text, text, text]) }),
});
export type ReportAdvice = StyleAdvice & { guidance?: z.infer<typeof reportAdviceSchema>['guidance'] };
