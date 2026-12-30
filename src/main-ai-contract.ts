import { z } from 'zod';
import { reportAdviceSchema } from './style-advice.ts';
import { quizSchema } from './quiz.ts';

export const mainLiveBase = '/_visora/synthetic-live';
export const mainLiveNotice = 'main-synthetic-live-v1';
export const mainPersonalBase = '/_visora/personal-test';
export const mainPersonalNotice = 'personal-face-only-v1';
const personalPreferences = quizSchema.omit({ age: true, heightCm: true, weightKg: true, waistCm: true, clothingSize: true });
export const personalVisionInput = z.strictObject({ adultSelfPhoto: z.literal(true), preferences: personalPreferences, png: z.base64().max(2_000_000) });

export const mainAiBase = '/_visora/offline';
export const mainAiNotice = 'offline-v1';
export const runIdSchema = z.uuidv4();
export const receiptSchema = z.strictObject({ receipt: runIdSchema });
const digest = z.string().regex(/^[a-f0-9]{64}$/);
export const mainVisionSchema = z.strictObject({
  runId: runIdSchema, stageId: z.literal('vision-result'), parentStageId: z.literal('vision-attempt'), advice: reportAdviceSchema,
  outfitSha256: digest, briefSha256: digest, adviceSha256: digest,
});
export type MainVision = z.infer<typeof mainVisionSchema>;

export const mainPortraits = {
  hair: { choice: 'belah-samping-taper', label: 'Rambut', title: 'Belah samping, taper rendah', description: 'Inspirasi dari depan; panjang dan taper belakang tidak dapat dinilai.' },
  glasses: { choice: 'soft-square-charcoal', label: 'Kacamata', title: 'Persegi membulat · grafit', description: 'Ilustrasi bingkai, bukan panduan ukuran atau ketepatan optik.' },
  future10: { choice: 'plus-10', label: 'Future Look +10', title: '+10 tahun', description: 'Ilustrasi kreatif, bukan prediksi.' },
  future20: { choice: 'plus-20', label: 'Future Look +20', title: '+20 tahun', description: 'Ilustrasi kreatif, bukan prediksi. Pasangan +10 dan +20 dibuat terpisah dari potret fiktif yang sama.' },
} as const;
export type MainPortrait = keyof typeof mainPortraits;
