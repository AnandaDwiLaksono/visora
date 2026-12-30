import { z } from 'zod';

export class ProviderError extends Error {
  readonly code: string;
  readonly status?: number;
  constructor(code: string, status?: number) { super(code); this.code = code; this.status = status; }
}

export type AIConfig = { base: URL; key: string; model: string; timeout: number };
export type Message = { role: 'user' | 'system'; content: string | ({ type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } })[] };
export const visionModel = 'cx/gpt-6.2-sol';
export const gateway = 'http://localhost:20128/v1';

export function visionConfigProblems(env = process.env) {
  const approved = (env.AI_APPROVED_MODELS || '').split(',').map(id => id.trim()).filter(Boolean);
  const timeout = Number(env.AI_TIMEOUT_MS || 15_000);
  const key = env.AI_API_KEY?.trim();
  return [
    [key && !/[\r\n]/.test(key), 'AI_API_KEY'],
    [approved.length === 1 && approved[0] === visionModel, 'AI_APPROVED_MODELS'],
    [(env.AI_BASE_URL || gateway) === gateway, 'AI_BASE_URL'],
    [(env.AI_MODEL || visionModel) === visionModel, 'AI_MODEL'],
    [!env.AI_FALLBACK_MODEL, 'AI_FALLBACK_MODEL'],
    [Number.isSafeInteger(timeout) && timeout >= 100 && timeout <= 60_000, 'AI_TIMEOUT_MS'],
  ].filter(([ok]) => !ok).map(([, name]) => name as string);
}

export function aiConfig(env = process.env): AIConfig {
  if (visionConfigProblems(env).length) throw new ProviderError('configuration');
  return { base: new URL(gateway), key: env.AI_API_KEY!.trim(), model: visionModel, timeout: Number(env.AI_TIMEOUT_MS || 15_000) };
}

export async function gatewayRequest(config: AIConfig, route: 'models' | 'chat/completions', body?: object, cancellation?: AbortSignal, request = fetch) {
  const deadline = AbortSignal.timeout(config.timeout);
  const signal = cancellation ? AbortSignal.any([deadline, cancellation]) : deadline;
  const start = performance.now();
  const url = new URL(config.base); url.pathname = `${url.pathname.replace(/\/$/, '')}/${route}`;
  let response: Response;
  try {
    signal.throwIfAborted();
    response = await request(url, { method: body ? 'POST' : 'GET', redirect: 'manual', signal, headers: {
      Authorization: `Bearer ${config.key}`, Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}),
    }, body: body && JSON.stringify(body) });
  } catch { throw new ProviderError(signal.aborted ? 'timeout' : 'unavailable'); }
  if (!response.ok) { await response.body?.cancel().catch(() => {}); throw new ProviderError('provider_http', response.status); }
  const reader = response.body?.getReader();
  if (!reader) throw new ProviderError('invalid_response');
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let raw = '', size = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 2_000_000) { void reader.cancel().catch(() => {}); throw new ProviderError('invalid_response'); }
      raw += decoder.decode(value, { stream: true });
    }
    return { raw: JSON.parse(raw + decoder.decode()) as unknown, elapsedMs: Math.round(performance.now() - start) };
  } catch { throw new ProviderError(signal.aborted ? 'timeout' : 'invalid_response'); }
  finally { reader.releaseLock(); }
}

const envelope = z.object({ model: z.string().min(1), choices: z.tuple([z.object({ finish_reason: z.literal('stop'), message: z.object({ content: z.string().min(1).max(32_000) }) })]) });
export async function complete<T>(config: AIConfig, messages: Message[], schema?: z.ZodType<T>, signal?: AbortSignal, request = fetch): Promise<{ data: T | string; model: string; elapsedMs: number }> {
  const { model } = config;
  const { raw, elapsedMs } = await gatewayRequest(config, 'chat/completions', { model, messages, stream: false, ...(schema ? { response_format: { type: 'json_object' } } : {}) }, signal, request);
  const parsed = envelope.safeParse(raw);
  if (!parsed.success) throw new ProviderError('invalid_response');
  // One supported 9Router echo; this is not upstream attestation.
  const approvedAlias = [gateway, `${gateway}/`].includes(config.base.href) && model === visionModel && parsed.data.model === 'gpt-6.2-sol';
  if (parsed.data.model !== model && !approvedAlias) throw new ProviderError('model_mismatch');
  const { content } = parsed.data.choices[0].message;
  if (!schema) return { data: content, model, elapsedMs };
  let json: unknown;
  try { json = JSON.parse(content); } catch { throw new ProviderError('invalid_response'); }
  const checked = schema.safeParse(json);
  if (!checked.success) throw new ProviderError('invalid_response');
  return { data: checked.data, model, elapsedMs };
}
