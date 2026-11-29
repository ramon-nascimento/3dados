import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { DiceError } from '../../src/core/errors';
import { ImageCache, type LoadedImage } from '../../src/renderer/image-cache';

/** Carregador controlado pelo teste: cada URL resolve ou rejeita quando o teste manda. */
function fakeLoader() {
  const pending = new Map<
    string,
    { resolve: (image: LoadedImage) => void; reject: (error: Error) => void }[]
  >();
  const calls: string[] = [];
  const loader = (url: string) => {
    calls.push(url);
    return new Promise<LoadedImage>((resolve, reject) => {
      pending.set(url, [...(pending.get(url) ?? []), { resolve, reject }]);
    });
  };
  const image = (url: string): LoadedImage => ({
    source: { url } as unknown as CanvasImageSource,
    width: 64,
    height: 32,
  });
  return {
    loader,
    calls,
    finish(url: string) {
      pending.get(url)?.shift()?.resolve(image(url));
    },
    fail(url: string) {
      pending.get(url)?.shift()?.reject(new Error('falhou'));
    },
  };
}

describe('cache de imagens das faces', () => {
  let warn: MockInstance<typeof console.warn>;

  beforeEach(() => {
    warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    warn.mockRestore();
    vi.useRealTimers();
  });

  it('carrega uma vez e reaproveita, inclusive o carregamento em andamento', async () => {
    const fake = fakeLoader();
    const cache = new ImageCache({ loader: fake.loader });
    const first = cache.load('/a.png');
    const second = cache.load('/a.png');
    expect(fake.calls).toEqual(['/a.png']);
    expect(cache.get('/a.png')).toBeUndefined();
    fake.finish('/a.png');
    const image = await first;
    expect(image).toMatchObject({ width: 64, height: 32 });
    expect(await second).toBe(image);
    expect(cache.get('/a.png')).toBe(image);
    expect(await cache.load('/a.png')).toBe(image);
    expect(fake.calls).toHaveLength(1);
    expect(cache.size).toBe(1);
  });

  it('falha resolve com undefined, avisa uma vez e não tenta de novo sozinha', async () => {
    const fake = fakeLoader();
    const cache = new ImageCache({ loader: fake.loader });
    const loading = cache.load('/quebrada.png');
    fake.fail('/quebrada.png');
    expect(await loading).toBeUndefined();
    expect(await cache.load('/quebrada.png')).toBeUndefined();
    expect(fake.calls).toHaveLength(1);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0]![0]).toMatch(/"\/quebrada\.png" não carregou.*falhou/);
    expect(cache.size).toBe(0);
  });

  it('`retry` tenta de novo uma imagem que tinha falhado', async () => {
    const fake = fakeLoader();
    const cache = new ImageCache({ loader: fake.loader });
    const loading = cache.load('/a.png');
    fake.fail('/a.png');
    await loading;
    const again = cache.load('/a.png', { retry: true });
    expect(fake.calls).toHaveLength(2);
    fake.finish('/a.png');
    expect(await again).toBeDefined();
    expect(cache.get('/a.png')).toBeDefined();
  });

  it('um carregamento que passa do tempo é dado como falho', async () => {
    vi.useFakeTimers();
    const fake = fakeLoader();
    const cache = new ImageCache({ loader: fake.loader, timeoutMs: 1000 });
    const loading = cache.load('/lenta.png');
    await vi.advanceTimersByTimeAsync(1000);
    expect(await loading).toBeUndefined();
    expect(warn.mock.calls[0]![0]).toMatch(/Tempo esgotado \(1000 ms\)/);
    // A resposta atrasada não ressuscita a imagem.
    fake.finish('/lenta.png');
    await vi.advanceTimersByTimeAsync(0);
    expect(cache.get('/lenta.png')).toBeUndefined();
  });

  it('loadAll rejeita com ASSET_LOAD_FAILED e as URLs que falharam', async () => {
    const fake = fakeLoader();
    const cache = new ImageCache({ loader: fake.loader });
    const all = cache.loadAll(['/a.png', '/b.png', '/a.png', '/c.png']);
    expect(fake.calls).toEqual(['/a.png', '/b.png', '/c.png']);
    fake.finish('/a.png');
    fake.fail('/b.png');
    fake.fail('/c.png');
    const error = await all.catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(DiceError);
    expect((error as DiceError).code).toBe('ASSET_LOAD_FAILED');
    expect((error as DiceError).details).toEqual({ urls: ['/b.png', '/c.png'] });

    // Uma nova chamada tenta de novo só as que falharam.
    const again = cache.loadAll(['/a.png', '/b.png', '/c.png']);
    expect(fake.calls).toEqual(['/a.png', '/b.png', '/c.png', '/b.png', '/c.png']);
    fake.finish('/b.png');
    fake.finish('/c.png');
    await expect(again).resolves.toBeUndefined();
  });

  it('guarda no máximo `capacity` imagens, descartando as usadas há mais tempo', async () => {
    const fake = fakeLoader();
    const cache = new ImageCache({ loader: fake.loader, capacity: 2 });
    for (const url of ['/a.png', '/b.png']) {
      const loading = cache.load(url);
      fake.finish(url);
      await loading;
    }
    // Usa `/a.png` de novo: `/b.png` passa a ser a mais antiga.
    await cache.load('/a.png');
    const loading = cache.load('/c.png');
    fake.finish('/c.png');
    await loading;
    expect(cache.size).toBe(2);
    expect(cache.get('/b.png')).toBeUndefined();
    expect(cache.get('/a.png')).toBeDefined();
    expect(cache.get('/c.png')).toBeDefined();
  });

  it('clear esquece tudo e descarta o que ainda estava carregando', async () => {
    const fake = fakeLoader();
    const cache = new ImageCache({ loader: fake.loader });
    const done = cache.load('/a.png');
    fake.finish('/a.png');
    await done;
    const loading = cache.load('/b.png');
    cache.clear();
    fake.finish('/b.png');
    expect(await loading).toBeUndefined();
    expect(cache.size).toBe(0);
    expect(cache.get('/a.png')).toBeUndefined();
    expect(warn).not.toHaveBeenCalled();
  });
});
