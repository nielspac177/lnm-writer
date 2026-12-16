/**
 * CLIP image and text embeddings for the figure library's visual channel.
 *
 * One shared space for images and text: a figure's image and a description of
 * how it should look ("glass brain with red and blue clusters") land near each
 * other, so the library can be searched by look as well as by caption.
 *
 * CLIP was trained on web photos, not scientific figures: it is good at layout
 * and colour ("surface render, hot colormap, four views"), weak at domain
 * meaning ("lesion network map"). That is why it is its own mode and a third
 * vote in "multimodal", never a replacement for the caption channels.
 */

import { modelCacheDir } from "../corpus/store.js";

export const CLIP_MODEL = "Xenova/clip-vit-base-patch32";
export const CLIP_DIMS = 512;

export interface Clip {
  image(paths: string[]): Promise<Float32Array[]>;
  text(texts: string[]): Promise<Float32Array[]>;
}

function normalize(v: Float32Array): Float32Array {
  let n = 0;
  for (const x of v) n += x * x;
  n = Math.sqrt(n) || 1;
  return v.map((x) => x / n);
}

function rows(data: Float32Array, count: number): Float32Array[] {
  return Array.from({ length: count }, (_, i) => normalize(data.slice(i * CLIP_DIMS, (i + 1) * CLIP_DIMS)));
}

let clipPromise: Promise<Clip> | undefined;

/** Lazily load CLIP (~150 MB on first use, into the shared model cache). */
export function getClip(): Promise<Clip> {
  clipPromise ??= (async () => {
    const t = await import("@huggingface/transformers");
    t.env.cacheDir = modelCacheDir();
    const [processor, vision, tokenizer, textModel] = await Promise.all([
      t.AutoProcessor.from_pretrained(CLIP_MODEL),
      t.CLIPVisionModelWithProjection.from_pretrained(CLIP_MODEL, { dtype: "q8" }),
      t.AutoTokenizer.from_pretrained(CLIP_MODEL),
      t.CLIPTextModelWithProjection.from_pretrained(CLIP_MODEL, { dtype: "q8" }),
    ]);
    return {
      async image(paths) {
        const images = await Promise.all(paths.map((p) => t.RawImage.read(p)));
        const inputs = await processor(images);
        const { image_embeds } = (await vision(inputs)) as { image_embeds: { data: Float32Array } };
        return rows(image_embeds.data, paths.length);
      },
      async text(texts) {
        const inputs = tokenizer(texts, { padding: true, truncation: true });
        const { text_embeds } = (await textModel(inputs)) as { text_embeds: { data: Float32Array } };
        return rows(text_embeds.data, texts.length);
      },
    };
  })();
  return clipPromise;
}
