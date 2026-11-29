import { expect, test, type Page } from '@playwright/test';
import type { RollOutcome, RollRequest } from '../../src/core/types';
import type { FaceImage, ThemeConfig } from '../../src/customization';

// Capturas de referência das imagens nas faces, nos dois modos, em todos os
// formatos de face (triângulo, quadrado, pipa, pentágono) e no d100. As
// imagens são servidas pelo próprio teste. Como em materials.spec.ts, as
// referências são por sistema operacional e geradas com WebGL por software.

test.use({ viewport: { width: 960, height: 600 } });

/** Figura com transparência e um lado reconhecível: mostra o encaixe e a orientação. */
function figure(color: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128">
    <circle cx="64" cy="64" r="56" fill="${color}" stroke="#1b1b1b" stroke-width="8"/>
    <path d="M64 20 L92 84 H36 Z" fill="#ffffff"/>
  </svg>`;
}

/** Fundo sem transparência, mais largo que alto: mostra o recorte pelo contorno da face. */
function backdrop(from: string, to: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="192" height="128">
    <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/>
    </linearGradient></defs>
    <rect width="192" height="128" fill="url(#g)"/>
    <path d="M0 0 H192 V128 H0 Z" fill="none" stroke="#ffffff" stroke-width="12"/>
  </svg>`;
}

const IMAGES: Record<string, string> = {
  'figura-a.svg': figure('#d1344b'),
  'figura-b.svg': figure('#2f7fd1'),
  'fundo-a.svg': backdrop('#ffd76a', '#e2572b'),
  'fundo-b.svg': backdrop('#7fe0c3', '#23608f'),
};

function all(keys: readonly string[], image: (index: number) => FaceImage) {
  return Object.fromEntries(keys.map((key, index) => [key, image(index)]));
}

function range(from: number, to: number): string[] {
  return Array.from({ length: to - from + 1 }, (_, i) => String(from + i));
}

const DICE: Record<string, string[]> = {
  d4: range(1, 4),
  d6: range(1, 6),
  d8: range(1, 8),
  d10: range(0, 9),
  d12: range(1, 12),
  d20: range(1, 20),
  'd100:tens': range(0, 9).map((digit) => `${digit}0`),
  'd100:units': range(0, 9),
};

function theme(id: string, image: (index: number) => FaceImage): ThemeConfig {
  return {
    schemaVersion: 2,
    id,
    name: id,
    material: 'plastic',
    colors: { primary: '#efe9dc', secondary: '#d9d0bd', numbers: '#24272d' },
    faceImages: Object.fromEntries(
      Object.entries(DICE).map(([type, keys]) => [type, all(keys, image)]),
    ),
  };
}

const THEMES: ThemeConfig[] = [
  theme('figuras', (i) => ({ url: `/test-images/figura-${i % 2 === 0 ? 'a' : 'b'}.svg` })),
  theme('fundos', (i) => ({
    url: `/test-images/fundo-${i % 2 === 0 ? 'a' : 'b'}.svg`,
    mode: 'background',
  })),
  theme('fundos-inteiros', (i) => ({
    url: `/test-images/fundo-${i % 2 === 0 ? 'a' : 'b'}.svg`,
    mode: 'background',
    fit: 'contain',
  })),
  {
    // Vidro com emissão nos números: a figura conta como número (opaca e
    // brilhante) e o fundo como corpo (translúcido).
    ...theme('vidro', (i) =>
      i % 2 === 0
        ? { url: '/test-images/figura-a.svg' }
        : { url: '/test-images/fundo-b.svg', mode: 'background' },
    ),
    material: 'glass',
    colors: { primary: '#3d8fd1', secondary: '#1f5d8f', numbers: '#ffffff' },
    emissive: { color: '#ffffff', intensity: 0.8, target: 'numbers' },
  },
];

function showcase(themeId: string): RollRequest {
  return {
    seed: 12,
    dice: [
      { type: 'd20', values: [20], theme: themeId, ids: ['d20'] },
      { type: 'd12', values: [12], theme: themeId, ids: ['d12'] },
      { type: 'd10', values: [7], theme: themeId, ids: ['d10'] },
      { type: 'd8', values: [8], theme: themeId, ids: ['d8'] },
      { type: 'd6', values: [6], theme: themeId, ids: ['d6'] },
      { type: 'd4', values: [4], theme: themeId, ids: ['d4'] },
      { type: 'd100', values: [57], theme: themeId, ids: ['d100'] },
    ],
  };
}

async function capture(page: Page, themeId: string, name: string) {
  for (const [file, body] of Object.entries(IMAGES)) {
    await page.route(`**/test-images/${file}`, (route) =>
      route.fulfill({ contentType: 'image/svg+xml', body }),
    );
  }
  await page.goto('/?quality=medium&effects=off');
  await expect(page.getByTestId('roll-status')).toHaveText('pronto');
  const outcome = (await page.evaluate(
    async ([themes, request]) => {
      const { engine } = (
        window as unknown as {
          __3dados: {
            engine: {
              registerTheme(theme: unknown): void;
              preloadTheme(id: string): Promise<void>;
              roll(r: unknown): { result: Promise<unknown> };
            };
          };
        }
      ).__3dados;
      for (const value of themes as { id: string }[]) {
        engine.registerTheme(value);
        await engine.preloadTheme(value.id);
      }
      return engine.roll(request).result;
    },
    [THEMES, showcase(themeId)] as const,
  )) as RollOutcome;
  expect(outcome.status).toBe('completed');
  await expect(page.getByTestId('dice-overlay')).toHaveScreenshot(`${name}.png`, {
    animations: 'disabled',
    maxDiffPixelRatio: 0.01,
  });
}

test.describe('capturas de referência das imagens nas faces', () => {
  test('figuras no lugar dos números', async ({ page }) => {
    await capture(page, 'figuras', 'imagens-no-lugar-do-numero');
  });

  test('fundos preenchendo a face, com o número por cima', async ({ page }) => {
    await capture(page, 'fundos', 'imagens-de-fundo');
  });

  test('fundos inteiros dentro da face', async ({ page }) => {
    await capture(page, 'fundos-inteiros', 'imagens-de-fundo-inteiras');
  });

  test('vidro com emissão: figura como número, fundo como corpo', async ({ page }) => {
    await capture(page, 'vidro', 'imagens-em-vidro');
  });
});
