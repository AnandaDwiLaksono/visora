import { localOutfit } from '../src/outfit.ts';
import { visionModel } from '../backend/provider.ts';

const haircut = (id: string) => ({ id, title: id, reason: 'Sesuai tekstur.', barber: 'Rapikan sisi.', maintenance: 'low', styling: 'Sisir ringan.' });
const advice = { photo: { contour: 'unclear', visibleHair: 'Gelap' }, interpretation: 'Contoh sintetis.', hair: ['crop','sweep','part'].map(haircut), glasses: { title: 'Tipis', details: 'Bingkai charcoal' }, outfit: localOutfit() };
const env = { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, AI_API_KEY: 'stub-only', AI_APPROVED_MODELS: visionModel };
const tfjs = { measurements: null, estimates: { shape: null, lighting: 'unverified' as const } };
const visionEnvelope = (data: unknown) => ({ model: visionModel, choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(data) } }] });
const dataUrl = (b: Buffer) => `data:image/png;base64,${b.toString('base64')}`;
export const outfitWireFixture = { advice, env, visionEnvelope, dataUrl, tfjs };
