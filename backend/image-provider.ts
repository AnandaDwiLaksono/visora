import { z } from 'zod';
import { quadrantPng } from './fixture.ts';
import { ProviderError } from './provider.ts';

type Result = { model: string; reportedModel: string | null; png: Buffer };
export type ImageFixtureAdapter = (operation: 'generate' | 'edit', signal?: AbortSignal, edit?: { reference: Buffer; prompt: string; bodyReference?: Buffer }) => Promise<Result>;
const responseSchema = z.object({ model: z.string().optional(), created: z.number().int().positive().optional(), data: z.tuple([z.object({ b64_json: z.base64().max(8_000_000) })]) });
const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
export const imageModel = 'cx/gpt-image-2';
const validReference = (ref: Buffer) => ref.length >= 33 && ref.length <= 4_000_000 && ref.subarray(0, 8).equals(signature) && ref.toString('ascii', 12, 16) === 'IHDR';
const dataUrl = (ref: Buffer) => `data:image/png;base64,${ref.toString('base64')}`;
// Synthetic transport only; no user input or mounted route.
export function createImageFixtureAdapter(config: { base: URL; model: string; key: string; transport?: '9router-codex-v063' }, request = fetch): ImageFixtureAdapter {
  const { base, model } = config;
  const key = config.key.trim();
  if (!/^http:\/\/(localhost|127\.0\.0\.1):\d+\/v1$/.test(base.href) || !key || /[\r\n]/.test(key) || !/^[a-z0-9_.-]+(?:\/[a-z0-9_.-]+)+$/i.test(model)) throw new ProviderError('configuration');
  const router = config.transport === '9router-codex-v063';
  if (router && model !== imageModel) throw new ProviderError('configuration');
  return async (operation, cancellation, edit) => {
    const editing = operation === 'edit';
    if (edit && (!editing || !router || !validReference(edit.reference) || (edit.bodyReference && !validReference(edit.bodyReference)) || !edit.prompt.trim() || edit.prompt.length > 6_000)) throw new ProviderError('configuration');
    const prompt = edit?.prompt ?? (editing ? 'Swap the top-left and bottom-right colors of the synthetic quadrant grid. Output a PNG.' : 'Create a flat four-quadrant red, green, blue and yellow synthetic grid. Output a PNG.');
    const image = edit ? dataUrl(edit.reference) : editing ? quadrantPng([0, 1, 2, 3]) : undefined;
    // v0.6.3 reads images before image. Use only the array for ordered face/body references.
    const references = edit?.bodyReference ? { images: [image, dataUrl(edit.bodyReference)] } : { image };
    const multipart = editing && !router;
    const form = new FormData();
    if (multipart && image) {
      form.set('model', model); form.set('prompt', prompt); form.set('response_format', 'b64_json');
      form.set('image', new Blob([Uint8Array.from(Buffer.from(image.split(',')[1], 'base64'))], { type: 'image/png' }), 'synthetic.png');
    }
    const signal = AbortSignal.any([AbortSignal.timeout(router ? 120_000 : 30_000), ...(cancellation ? [cancellation] : [])]);
    if (signal.aborted) throw new ProviderError('timeout');
    const response = await request(`${base.href}/images/${multipart ? 'edits' : 'generations'}`, {
      method: 'POST', redirect: 'error', signal, headers: { Authorization: `Bearer ${key}`, Accept: 'application/json', ...(!multipart && { 'Content-Type': 'application/json' }) },
      body: multipart ? form : JSON.stringify({ model, prompt, n: 1, response_format: 'b64_json', ...(router && { output_format: 'png', ...references }) }),
    }).catch(() => { throw new ProviderError(signal.aborted ? 'timeout' : 'unavailable'); });
    if (!response.ok) { await response.body?.cancel().catch(() => {}); throw new ProviderError('provider_http', response.status); }
    const reader = response.body?.getReader();
    if (!reader) throw new ProviderError('invalid_response');
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.length;
        if (size > 8_100_000) { await reader.cancel(); throw new ProviderError('invalid_response'); }
        chunks.push(value);
      }
      const parsed = responseSchema.safeParse(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      if (!parsed.success || (parsed.data.model === undefined ? !router || !parsed.data.created : parsed.data.model !== model)) throw new ProviderError('invalid_response');
      const png = Buffer.from(parsed.data.data[0].b64_json, 'base64');
      if (png.length < 33 || !png.subarray(0, 8).equals(signature) || png.toString('ascii', 12, 16) !== 'IHDR' || !png.readUInt32BE(16) || !png.readUInt32BE(20)) throw new ProviderError('invalid_response');
      // The versioned transport may omit the echo; requested model is not upstream attestation.
      return { model, reportedModel: parsed.data.model ?? null, png };
    } catch { throw new ProviderError(signal.aborted ? 'timeout' : 'invalid_response'); }
    finally { reader.releaseLock(); }
  };
}
