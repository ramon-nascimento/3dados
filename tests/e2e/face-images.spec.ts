import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { expect, test, type Page } from '@playwright/test';
import { STANDARD_DICE } from '../../src/core/dice/standard';
import { readFace } from '../../src/core/face-reading';
import type { Quat } from '../../src/core/math';
import type { RollOutcome, RollRequest } from '../../src/core/types';
import type { ThemeConfig } from '../../src/customization';

const D6 = STANDARD_DICE.find((die) => die.type === 'd6')!;
/** Lado da célula do atlas (`ATLAS_CELL_SIZE` do renderer) e colunas do atlas do d6. */
const CELL = 256;
const D6_COLUMNS = 3;

const RED: readonly [number, number, number] = [255, 0, 0];
const BLUE: readonly [number, number, number] = [0, 0, 255];

type Pixel = [number, number, number, number];

interface Hooks {
  engine: {
    roll(request: unknown): { result: Promise<unknown> };
    registerTheme(theme: unknown): void;
    preloadTheme(id: string): Promise<void>;
    getDiceOnTable(): { dieId: string; type: string; rotation: Quat }[];
    getStats(): { render: { geometries: number; textures: number } };
    destroy(): void;
    deps: {
      renderer: {
        resources: Map<string, { users: number; material: { map: { image: HTMLCanvasElement } } }>;
      };
    };
  };
}

function svg(color: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="${color}"/></svg>`;
}

/** Abre o playground com as imagens de teste servidas pelo próprio Playwright. */
async function open(page: Page) {
  const warnings: string[] = [];
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'warning') warnings.push(message.text());
    // O navegador registra por conta própria os pedidos que falham.
    if (message.type() === 'error' && !/Failed to load resource|CORS policy/.test(message.text())) {
      errors.push(message.text());
    }
  });
  const image = (color: string) => ({ contentType: 'image/svg+xml', body: svg(color) });
  await page.route('**/test-images/red.svg', (route) => route.fulfill(image('#ff0000')));
  await page.route('**/test-images/blue.svg', (route) => route.fulfill(image('#0000ff')));
  await page.route('**/test-images/missing.svg', (route) => route.fulfill({ status: 404 }));
  await page.route('**/test-images/not-an-image.svg', (route) =>
    route.fulfill({ contentType: 'image/png', body: 'isto não é uma imagem' }),
  );
  // Só responde quando o teste manda: uma imagem que demora mais que a rolagem.
  let releaseSlow = () => {};
  const slowReleased = new Promise<void>((resolve) => {
    releaseSlow = resolve;
  });
  await page.route('**/test-images/slow.svg', async (route) => {
    await slowReleased;
    await route.fulfill(image('#ff0000'));
  });
  await page.goto('/?effects=off');
  await expect(page.getByTestId('roll-status')).toHaveText('pronto');
  return { warnings, errors, releaseSlow };
}

function register(page: Page, theme: ThemeConfig): Promise<void> {
  return page.evaluate((value) => {
    (window as unknown as { __3dados: Hooks }).__3dados.engine.registerTheme(value);
  }, theme);
}

async function roll(page: Page, request: RollRequest) {
  return page.evaluate(async (req) => {
    const { engine } = (window as unknown as { __3dados: Hooks }).__3dados;
    const outcome = await engine.roll(req).result;
    return { outcome, table: engine.getDiceOnTable() };
  }, request) as Promise<{
    outcome: RollOutcome;
    table: { dieId: string; type: string; rotation: Quat }[];
  }>;
}

/** Cor do centro da célula de uma face no atlas do d6 em uso na mesa. */
function centerOf(page: Page, faceId: string): Promise<Pixel> {
  const index = D6.faces.findIndex((face) => face.id === faceId);
  const x = ((index % D6_COLUMNS) + 0.5) * CELL;
  const y = (Math.floor(index / D6_COLUMNS) + 0.5) * CELL;
  return page.evaluate(
    ([px, py]) => {
      const { engine } = (window as unknown as { __3dados: Hooks }).__3dados;
      const inUse = [...engine.deps.renderer.resources]
        .filter(([key, resources]) => key.startsWith('d6|') && resources.users > 0)
        .map(([, resources]) => resources);
      if (inUse.length !== 1) throw new Error(`Esperado um atlas de d6 em uso: ${inUse.length}.`);
      const canvas = inUse[0]!.material.map.image;
      return [...canvas.getContext('2d')!.getImageData(px!, py!, 1, 1).data] as Pixel;
    },
    [x, y],
  );
}

function themeWith(id: string, faceImages: ThemeConfig['faceImages']): ThemeConfig {
  return {
    schemaVersion: 2,
    id,
    name: id,
    material: 'plastic',
    // Corpo e números sem vermelho nem azul puros, para não confundir com as imagens.
    colors: { primary: '#efe9dc', secondary: '#d9d0bd', numbers: '#24272d' },
    ...(faceImages ? { faceImages } : {}),
  };
}

const ONE_D6: RollRequest = { seed: 4, dice: [{ type: 'd6', values: [1], ids: ['a'] }] };

test.describe('imagens nas faces', () => {
  // Servidor de outra origem que entrega a imagem sem `Access-Control-Allow-Origin`.
  // Precisa ser um servidor de verdade: uma resposta simulada pelo Playwright
  // ganha os cabeçalhos CORS sozinha.
  let foreign: Server;
  let foreignUrl: string;

  test.beforeAll(async () => {
    foreign = createServer((_, response) => {
      response.writeHead(200, { 'Content-Type': 'image/svg+xml' });
      response.end(svg('#ff0000'));
    });
    await new Promise<void>((resolve) => foreign.listen(0, '127.0.0.1', resolve));
    foreignUrl = `http://127.0.0.1:${(foreign.address() as AddressInfo).port}/sem-cors.svg`;
  });

  test.afterAll(async () => {
    await new Promise((resolve) => foreign.close(resolve));
  });

  test('a imagem entra no lugar do número ou como fundo, e o valor não muda', async ({ page }) => {
    const { warnings, errors } = await open(page);
    await register(
      page,
      themeWith('figuras', {
        d6: {
          '1': { url: '/test-images/red.svg' },
          '2': { url: '/test-images/blue.svg', mode: 'background' },
        },
      }),
    );
    const { outcome, table } = await roll(page, {
      ...ONE_D6,
      dice: [{ ...ONE_D6.dice[0]!, theme: 'figuras' }],
    });
    expect(outcome.status).toBe('completed');
    expect(readFace(D6, table[0]!.rotation).face.value).toBe(1);

    // `replace`: a imagem ocupa o centro da face 1, onde ficaria o número.
    expect((await centerOf(page, '1')).slice(0, 3)).toEqual(RED);
    // `background`: a imagem cobre a face 2 e o número é desenhado por cima;
    // um canto da célula, longe do número, mostra a imagem.
    const corner = await page.evaluate(
      ([index, cell, columns]) => {
        const { engine } = (window as unknown as { __3dados: Hooks }).__3dados;
        const [, resources] = [...engine.deps.renderer.resources].find(
          ([key, entry]) => key.startsWith('d6|') && entry.users > 0,
        )!;
        const context = resources.material.map.image.getContext('2d')!;
        const left = (index! % columns!) * cell!;
        const top = Math.floor(index! / columns!) * cell!;
        return [...context.getImageData(left + cell! * 0.12, top + cell! * 0.12, 1, 1).data];
      },
      [D6.faces.findIndex((face) => face.id === '2'), CELL, D6_COLUMNS],
    );
    expect(corner.slice(0, 3)).toEqual(BLUE);
    // Uma face sem imagem continua com o corpo do tema.
    const untouched = await centerOf(page, '3');
    expect(untouched.slice(0, 3)).not.toEqual(RED);
    expect(untouched.slice(0, 3)).not.toEqual(BLUE);

    expect(warnings.filter((text) => text.includes('[3dados]'))).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('imagem ausente, inválida ou sem CORS: a rolagem conclui com o número e um aviso', async ({
    page,
  }) => {
    const { warnings, errors } = await open(page);
    await register(
      page,
      themeWith('quebrado', {
        d6: {
          '1': { url: '/test-images/missing.svg' },
          '2': { url: '/test-images/not-an-image.svg' },
          '3': { url: foreignUrl },
          '4': { url: '/test-images/red.svg' },
        },
      }),
    );
    for (let i = 0; i < 2; i++) {
      const { outcome, table } = await roll(page, {
        seed: 4 + i,
        dice: [{ type: 'd6', values: [1], ids: ['a'], theme: 'quebrado' }],
      });
      expect(outcome.status).toBe('completed');
      expect(readFace(D6, table[0]!.rotation).face.value).toBe(1);
    }
    for (const face of ['1', '2', '3']) {
      expect((await centerOf(page, face)).slice(0, 3)).not.toEqual(RED);
    }
    // A imagem que carregou aparece, mesmo com as outras falhando.
    expect((await centerOf(page, '4')).slice(0, 3)).toEqual(RED);

    // Um aviso por imagem, mesmo com duas rolagens.
    const ours = warnings.filter((text) => text.includes('não carregou'));
    expect(ours).toHaveLength(3);
    expect(ours.join('\n')).toMatch(/missing\.svg/);
    expect(ours.join('\n')).toMatch(/not-an-image\.svg/);
    expect(ours.join('\n')).toMatch(/sem-cors\.svg/);
    expect(errors).toEqual([]);
  });

  test('imagem lenta não segura a rolagem e aparece na rolagem seguinte', async ({ page }) => {
    test.slow();
    const { errors, releaseSlow } = await open(page);
    await register(page, themeWith('lento', { d6: { '1': { url: '/test-images/slow.svg' } } }));
    const request: RollRequest = {
      seed: 4,
      dice: [{ type: 'd6', values: [1], ids: ['a'], theme: 'lento' }],
    };
    // A imagem ainda não respondeu: a rolagem conclui assim mesmo, depois da
    // espera limitada (4 s), com o número na face.
    const started = Date.now();
    expect((await roll(page, request)).outcome.status).toBe('completed');
    expect(Date.now() - started).toBeGreaterThan(3500);
    expect((await centerOf(page, '1')).slice(0, 3)).not.toEqual(RED);

    releaseSlow();

    await page.evaluate(() =>
      (window as unknown as { __3dados: Hooks }).__3dados.engine.preloadTheme('lento'),
    );
    // `preloadTheme` redesenha os dados que já estão na mesa.
    await expect.poll(async () => (await centerOf(page, '1')).slice(0, 3)).toEqual(RED);
    expect((await roll(page, request)).outcome.status).toBe('completed');
    expect((await centerOf(page, '1')).slice(0, 3)).toEqual(RED);
    expect(errors).toEqual([]);
  });

  test('preloadTheme informa as URLs que falharam', async ({ page }) => {
    await open(page);
    await register(
      page,
      themeWith('conferir', {
        d6: { '1': { url: '/test-images/red.svg' }, '2': { url: '/test-images/missing.svg' } },
        d20: { '20': { url: '/test-images/not-an-image.svg' } },
      }),
    );
    const failure = await page.evaluate(async () => {
      const { engine } = (window as unknown as { __3dados: Hooks }).__3dados;
      try {
        await engine.preloadTheme('conferir');
        return null;
      } catch (error) {
        const { code, details } = error as { code: string; details: { urls: string[] } };
        return { code, urls: details.urls };
      }
    });
    expect(failure).toEqual({
      code: 'ASSET_LOAD_FAILED',
      urls: ['/test-images/missing.svg', '/test-images/not-an-image.svg'],
    });

    await register(page, themeWith('conferir', { d6: { '1': { url: '/test-images/red.svg' } } }));
    await page.evaluate(() =>
      (window as unknown as { __3dados: Hooks }).__3dados.engine.preloadTheme('conferir'),
    );
  });

  test('temas com imagens não acumulam texturas, e destroy libera tudo', async ({ page }) => {
    const { errors } = await open(page);
    const memory = () =>
      page.evaluate(() => {
        const { render } = (window as unknown as { __3dados: Hooks }).__3dados.engine.getStats();
        return { geometries: render.geometries, textures: render.textures };
      });
    const request = (theme?: string): RollRequest => ({
      seed: 9,
      dice: [{ type: 'd6', count: 2, ...(theme ? { theme } : {}) }],
    });
    await roll(page, request());
    const plain = await memory();

    await register(
      page,
      themeWith('figuras', {
        d6: {
          '1': { url: '/test-images/red.svg' },
          '6': { url: '/test-images/blue.svg', mode: 'background' },
        },
      }),
    );
    await roll(page, request('figuras'));
    const first = await memory();
    // A imagem é composta no atlas: o tema com imagens custa o mesmo que outro tema.
    expect(first.textures - plain.textures).toBeLessThanOrEqual(1);
    for (let i = 0; i < 5; i++) await roll(page, request('figuras'));
    expect(await memory()).toEqual(first);

    const left = await page.evaluate(() => {
      const { engine } = (window as unknown as { __3dados: Hooks }).__3dados;
      engine.destroy();
      const { geometries, textures } = engine.getStats().render;
      return { geometries, textures };
    });
    expect(left).toEqual({ geometries: 0, textures: 0 });
    expect(errors).toEqual([]);
  });

  test('o painel do playground aplica, lista e remove imagens', async ({ page }) => {
    const { errors } = await open(page);
    await page.getByTestId('theme-image-url').fill('data:image/png;base64,AAAA');
    await page.getByTestId('theme-image-add').click();
    await expect(page.getByTestId('theme-status')).toContainText(
      'faceImages.d6.1.url: esperada uma URL http(s), blob: ou relativa',
    );
    await expect(page.getByTestId('theme-image-list').locator('li')).toHaveCount(0);

    await page.getByTestId('theme-image-key').selectOption('6');
    await page.getByTestId('theme-image-mode').selectOption('background');
    await page.getByTestId('theme-image-url').fill('/test-images/blue.svg');
    await page.getByTestId('theme-image-add').click();
    await expect(page.getByTestId('theme-image-list').locator('li')).toHaveCount(1);
    const json = JSON.parse(await page.getByTestId('theme-json').inputValue()) as ThemeConfig;
    expect(json.schemaVersion).toBe(2);
    expect(json.faceImages).toEqual({
      d6: { '6': { url: '/test-images/blue.svg', mode: 'background' } },
    });

    await page.getByTestId('theme-image-check').click();
    await expect(page.getByTestId('theme-status')).toContainText('carregadas');

    await page.getByTestId('theme-image-mode').selectOption('replace');
    await page.getByTestId('theme-image-examples').click();
    await expect(page.getByTestId('theme-image-list').locator('li')).toHaveCount(6);
    expect((await roll(page, ONE_D6)).outcome.status).toBe('completed');

    await page.getByTestId('theme-image-remove-d6-6').click();
    await expect(page.getByTestId('theme-image-list').locator('li')).toHaveCount(5);
    expect(errors).toEqual([]);
  });
});
