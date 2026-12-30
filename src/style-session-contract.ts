import { z } from 'zod';
import type { Profile } from './profile.ts';
import { buildPlan, variantSchema } from './style-plan.ts';
import type { Plan, Variant } from './style-plan.ts';

export const digest = z.string().regex(/^[a-f0-9]{64}$/);
export const sessionId = z.uuidv4();
export const slotSchema = z.enum(['hair','glasses','outfit','future10','future20']);
export const binding = {session:sessionId,recommendation:sessionId,reference:digest};
export const analysis = z.strictObject({...binding,variant:variantSchema, recommendationData:z.record(z.string(),z.unknown())});
export const maxImages = 5;

const observation = z.enum(['match','mismatch','not-visible']);
const checks = z.strictObject({subject:observation,headCoverage:observation,hairTexture:observation,colors:observation,
  eyewear:observation,accessories:observation,outfitCoverage:observation,constraints:observation});
export const fixtureReview = z.strictObject({request:sessionId,slot:slotSchema,reference:digest,brief:digest,output:digest,checks});
export const visual = z.strictObject({...binding,slot:slotSchema,brief:z.string().max(6000),png:z.base64().max(5_334_000),output:digest,checks,previous:digest.optional()});
export const visualRejection = z.strictObject({...binding,slot:slotSchema,checks});
export const hasMismatch = (review:z.infer<typeof checks>) => Object.values(review).includes('mismatch');

const variants = variantSchema.shape;
const same = (a:unknown,b:unknown) => JSON.stringify(a) === JSON.stringify(b);
export function allowedVariants(profile:Profile, shape:string|null) {
  const baseline = buildPlan(profile,shape);
  const choices:{variant:Variant;plan:Plan}[]=[];
  const noLayer = profile.layer?.includes('Tanpa luaran') || ['Blazer','Kardigan','Jaket ringan'].every(item=>profile.avoid?.includes(item));
  const preserveHead = profile.cut?.includes('Tidak mau potong') || profile.hairAvoid?.includes('Memotong') || profile.tie?.includes('Bisa diikat') || profile.hair || profile.veil;
  for (const line of variants.line.options) for (const contrast of variants.contrast.options) for (const focus of variants.focus.options) {
    if (focus==='layers' && noLayer) continue;
    const variant={line,contrast,focus}, plan=buildPlan(profile,shape,variant);
    // The model ranks checked tuples, never authors recommendations or overrides protected inputs.
    if (plan.visible!==baseline.visible || plan.covered!==baseline.covered || plan.glasses!==baseline.glasses || !same(plan.slots,baseline.slots) ||
        !same(plan.colors,baseline.colors) || plan.colors.some(color=>profile.reject?.includes(color)) || !same(plan.look.avoid,baseline.look.avoid) ||
        plan.look.coverage!==baseline.look.coverage || plan.look.texture!==baseline.look.texture || plan.look.makeup!==baseline.look.makeup ||
        ((profile.frame || !plan.glasses) && plan.look.eyewear!==baseline.look.eyewear) ||
        (preserveHead && plan.look.head!==baseline.look.head)) continue;
    choices.push({variant,plan});
  }
  return choices;
}

export function selectVariant(choices:ReturnType<typeof allowedVariants>, variant:Variant) {
  return choices.find(({variant:v})=>v.line===variant.line && v.contrast===variant.contrast && v.focus===variant.focus)?.plan;
}
