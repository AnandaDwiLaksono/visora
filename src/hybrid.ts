import { styleAdviceSchema } from './style-advice.ts';
import type { StyleAdvice } from './style-advice.ts';
import { outfitPrompt } from './outfit.ts';
import type { OutfitMode } from './outfit.ts';

export type ImageBrief = { id: 'hair' | 'glasses' | 'outfit'; title: string; prompt: string };
export type VisualState = ImageBrief & { status: 'queued' | 'loading' | 'ready' | 'timeout' | 'failed'; result?: string };

export function imageBriefs(advice: StyleAdvice, hairstyle: string, mode: OutfitMode = 'face-only'): ImageBrief[] {
  const { hair, glasses, outfit } = styleAdviceSchema.parse(advice);
  const selected = hair.find(x => x.id === hairstyle);
  if (!selected) throw new Error('unknown_hairstyle');
  const preserve = ' Preserve facial identity, apparent age, expression, skin texture, pose, framing and lighting. Do not beautify or alter other regions.';
  return [
    { id: 'hair', title: selected.title, prompt: `Edit hair only: ${selected.title}. Cut: ${selected.barber} Styling: ${selected.styling}${preserve}` },
    { id: 'glasses', title: glasses.title, prompt: `Edit eyewear only: ${glasses.title}. ${glasses.details}${preserve}` },
    { id: 'outfit', title: outfit.title, prompt: outfitPrompt(outfit, mode) },
  ];
}

export function createHybridRun(advice: StyleAdvice, hairstyle: string, edit: (brief: ImageBrief, signal: AbortSignal) => Promise<string>, publish: (state: VisualState[]) => void, deadlineMs: number) {
  let state: VisualState[] = imageBriefs(advice, hairstyle).map(brief => ({ ...brief, status: 'queued' }));
  const snapshot = () => state.map(x => ({ ...x }));
  let started = false;
  const run = async (brief: ImageBrief) => {
    const update = (status: VisualState['status'], result?: string) => {
      state = state.map(x => x.id === brief.id ? { ...brief, status, result } : x);
      publish(snapshot());
    };
    update('loading');
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const result = await Promise.race([edit(brief, controller.signal), new Promise<never>((_, reject) => {
        timer = setTimeout(() => { controller.abort(); reject(new Error('timeout')); }, deadlineMs);
      })]);
      if (!result) throw new Error('empty_image');
      update('ready', result);
    } catch { update(controller.signal.aborted ? 'timeout' : 'failed'); }
    finally { clearTimeout(timer); }
  };
  return { snapshot, async start() {
    if (started) return;
    started = true;
    for (const { id, title, prompt } of state) await run({ id, title, prompt });
  }, async retry(id: ImageBrief['id']) {
    const item = state.find(x => x.id === id);
    if (item?.status === 'failed' || item?.status === 'timeout') {
      const { id, title, prompt } = item;
      await run({ id, title, prompt });
    }
  } };
}
