import type { Photo } from './types';

type Extractor = {
  processor: any;
  tokenizer: any;
  vision: any;
  text: any;
};

const MODEL = 'Xenova/clip-vit-base-patch32';

const g = globalThis as unknown as {
  __photowardenClip?: { promise: Promise<Extractor | null> | null; state: string; error?: string };
};
g.__photowardenClip = g.__photowardenClip ?? { promise: null, state: 'idle' };
const cache = g.__photowardenClip;

export function modelState() {
  return { state: cache.state, error: cache.error, model: MODEL };
}

async function load(): Promise<Extractor | null> {
  if (cache.promise) return cache.promise;
  cache.state = 'loading';
  cache.promise = (async () => {
    try {
      const mod: any = await import('@huggingface/transformers');
      mod.env.useFSCache = true;
      if (process.env.HF_CACHE_DIR) mod.env.cacheDir = process.env.HF_CACHE_DIR;
      const [processor, tokenizer] = await Promise.all([
        mod.AutoProcessor.from_pretrained(MODEL),
        mod.AutoTokenizer.from_pretrained(MODEL),
      ]);
      const vision = await mod.CLIPVisionModelWithProjection.from_pretrained(MODEL, {
        dtype: 'q8',
      });
      const text = await mod.CLIPTextModelWithProjection.from_pretrained(MODEL, {
        dtype: 'q8',
      });
      cache.state = 'ready';
      return { processor, tokenizer, vision, text };
    } catch (error: any) {
      cache.error = String(error?.message ?? error);
      cache.state = 'unavailable';
      cache.promise = null;
      return null;
    }
  })();
  return cache.promise;
}

function normalize(values: Float32Array | number[]): number[] {
  const out = Array.from(values, (v) => Math.round(v * 1e5) / 1e5);
  let norm = 0;
  for (const v of out) norm += v * v;
  norm = Math.sqrt(norm) || 1;
  return out.map((v) => Math.round((v / norm) * 1e4) / 1e4);
}

let imageQueue: Promise<unknown> = Promise.resolve();

export async function embedImage(buffer: Buffer): Promise<number[] | null> {
  const run = async () => {
    const model = await load();
    if (!model) return null;
    try {
      const mod: any = await import('@huggingface/transformers');
      const image = await mod.RawImage.fromBlob(new Blob([buffer as any], { type: 'image/jpeg' }));
      const inputs = await model.processor([image]);
      const output = await model.vision(inputs);
      return normalize(output.image_embeds.data);
    } catch (error: any) {
      cache.error = String(error?.message ?? error);
      return null;
    }
  };
  const next = imageQueue.then(run, run);
  imageQueue = next.catch(() => undefined);
  return next as Promise<number[] | null>;
}

export async function embedText(query: string): Promise<number[] | null> {
  const model = await load();
  if (!model) return null;
  try {
    const inputs = model.tokenizer([query], {
      padding: true,
      truncation: true,
    });
    const output = await model.text(inputs);
    return normalize(output.text_embeds.data);
  } catch (error: any) {
    cache.error = String(error?.message ?? error);
    return null;
  }
}

export async function ensureModel() {
  const model = await load();
  return Boolean(model);
}

export type { Photo };
