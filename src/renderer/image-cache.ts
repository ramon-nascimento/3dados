import { DiceError } from '../core/errors';

/** Uma imagem pronta para `drawImage`, com o tamanho em pixels. */
export interface LoadedImage {
  source: CanvasImageSource;
  width: number;
  height: number;
}

/** Baixa e decodifica uma imagem. Rejeita se ela não puder ser usada. */
export type ImageLoader = (url: string) => Promise<LoadedImage>;

export interface ImageCacheOptions {
  loader?: ImageLoader;
  /** Tempo máximo de um carregamento, em milissegundos. */
  timeoutMs?: number;
  /** Quantas imagens ficam guardadas; passando disso, saem as usadas há mais tempo. */
  capacity?: number;
}

/** Maior lado guardado de uma imagem: o dobro da célula do atlas já sobra. */
export const IMAGE_MAX_SIZE = 512;
/** Um carregamento que passa disto é dado como falho. */
export const IMAGE_LOAD_TIMEOUT_MS = 15_000;
export const IMAGE_CACHE_CAPACITY = 96;

interface Entry {
  image?: LoadedImage;
  failed?: boolean;
  loading?: Promise<LoadedImage | undefined>;
}

/**
 * Carregador do navegador. Pede a imagem com CORS: sem os cabeçalhos, o
 * navegador recusa o carregamento, em vez de entregar uma imagem que
 * "contaminaria" o canvas do atlas e impediria o envio à GPU.
 *
 * A imagem é reduzida a no máximo {@link IMAGE_MAX_SIZE} pixels de lado e
 * guardada em um canvas: o atlas nunca a mostra maior que isso, e uma foto de
 * vários megapixels não fica na memória.
 */
export const browserImageLoader: ImageLoader = async (url) => {
  const element = new Image();
  element.crossOrigin = 'anonymous';
  element.decoding = 'async';
  await new Promise<void>((resolve, reject) => {
    element.onload = () => {
      resolve();
    };
    element.onerror = () => {
      reject(new Error('A imagem não carregou (rede, formato ou CORS).'));
    };
    element.src = url;
  });
  const { naturalWidth, naturalHeight } = element;
  // Um SVG sem tamanho próprio chega com 0×0: não há o que desenhar.
  if (naturalWidth === 0 || naturalHeight === 0) throw new Error('A imagem não tem tamanho.');
  const scale = Math.min(1, IMAGE_MAX_SIZE / Math.max(naturalWidth, naturalHeight));
  const width = Math.max(1, Math.round(naturalWidth * scale));
  const height = Math.max(1, Math.round(naturalHeight * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas 2D não está disponível.');
  context.imageSmoothingQuality = 'high';
  context.drawImage(element, 0, 0, width, height);
  return { source: canvas, width, height };
};

/**
 * Imagens das faces, por URL. Uma falha fica registrada e é avisada uma vez no
 * console; só um pedido explícito (`retry`) tenta de novo.
 */
export class ImageCache {
  private readonly entries = new Map<string, Entry>();
  private readonly loader: ImageLoader;
  private readonly timeoutMs: number;
  private readonly capacity: number;
  private generation = 0;

  constructor(options: ImageCacheOptions = {}) {
    this.loader = options.loader ?? browserImageLoader;
    this.timeoutMs = options.timeoutMs ?? IMAGE_LOAD_TIMEOUT_MS;
    this.capacity = options.capacity ?? IMAGE_CACHE_CAPACITY;
  }

  /** A imagem, se já estiver carregada. */
  get(url: string): LoadedImage | undefined {
    return this.entries.get(url)?.image;
  }

  /** Quantas imagens estão guardadas. Para testes. */
  get size(): number {
    let count = 0;
    for (const entry of this.entries.values()) if (entry.image) count++;
    return count;
  }

  /**
   * Carrega uma imagem, ou devolve o carregamento em andamento. Nunca rejeita:
   * resolve com `undefined` quando a imagem não pôde ser carregada.
   */
  load(url: string, options: { retry?: boolean } = {}): Promise<LoadedImage | undefined> {
    const existing = this.entries.get(url);
    if (existing?.image) {
      // Volta ao fim da fila: é o uso mais recente.
      this.entries.delete(url);
      this.entries.set(url, existing);
      return Promise.resolve(existing.image);
    }
    if (existing?.loading) return existing.loading;
    if (existing?.failed && !options.retry) return Promise.resolve(undefined);

    const entry: Entry = {};
    const generation = this.generation;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        reject(new Error(`Tempo esgotado (${this.timeoutMs} ms).`));
      }, this.timeoutMs);
    });
    entry.loading = Promise.race([this.loader(url), timeout])
      .then(
        (image): LoadedImage | undefined => {
          if (generation !== this.generation) return undefined;
          entry.image = image;
          this.trim();
          return image;
        },
        (error: unknown) => {
          if (generation !== this.generation) return undefined;
          entry.failed = true;
          const reason = error instanceof Error ? error.message : String(error);
          console.warn(
            `[3dados] A imagem "${url}" não carregou; a face mostra o número. ${reason}`,
          );
          return undefined;
        },
      )
      .finally(() => {
        clearTimeout(timer);
        delete entry.loading;
      });
    this.entries.set(url, entry);
    return entry.loading;
  }

  /**
   * Carrega várias imagens e rejeita com `ASSET_LOAD_FAILED` se alguma falhar.
   * Tenta de novo as que já tinham falhado.
   */
  async loadAll(urls: Iterable<string>): Promise<void> {
    const unique = [...new Set(urls)];
    const loaded = await Promise.all(unique.map((url) => this.load(url, { retry: true })));
    const failed = unique.filter((_, i) => loaded[i] === undefined);
    if (failed.length > 0) {
      throw new DiceError(
        'ASSET_LOAD_FAILED',
        `Não foi possível carregar ${failed.length} imagem(ns): ${failed.join(', ')}.`,
        { details: { urls: failed } },
      );
    }
  }

  /** Esquece tudo. Carregamentos em andamento são descartados quando terminam. */
  clear(): void {
    this.generation++;
    this.entries.clear();
  }

  private trim(): void {
    for (const [url, entry] of this.entries) {
      if (this.entries.size <= this.capacity) return;
      if (!entry.loading) this.entries.delete(url);
    }
  }
}
