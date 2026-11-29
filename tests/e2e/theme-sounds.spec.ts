import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import type { DiceEngine, ThemeConfig } from '../../src';

/**
 * Sons próprios do tema no Chromium real: o motor baixa os arquivos do tema,
 * decodifica, agenda os sons do tema na rolagem e cai no perfil base quando um
 * arquivo falha.
 */

const SOUNDS_DIR = resolve(import.meta.dirname, '../../assets/sounds');
// Amostras do pacote que uma rolagem de plástico nunca toca: as durações
// identificam os sons do tema entre os que tocaram.
const LAUNCH_FILE = 'bell.wav';
const IMPACT_FILE = 'thud.wav';

interface Probe {
  contexts: number;
  sources: { start: number; duration: number }[];
}

async function instrument(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const probe = { contexts: 0, sources: [] as { start: number; duration: number }[] };
    (window as unknown as { __audioProbe: typeof probe }).__audioProbe = probe;
    // O original é chamado com `.call(this, ...)` logo abaixo.
    // eslint-disable-next-line @typescript-eslint/unbound-method
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (when = 0, ...rest: number[]) {
      probe.sources.push({ start: when, duration: this.buffer?.duration ?? 0 });
      start.call(this, when, ...rest);
    };
  });
}

function durations(page: Page): Promise<number[]> {
  return page.evaluate(() =>
    (window as unknown as { __audioProbe: Probe }).__audioProbe.sources.map((s) => s.duration),
  );
}

const THEME: ThemeConfig = {
  schemaVersion: 3,
  id: 'sons-e2e',
  name: 'Sons e2e',
  material: 'plastic',
  colors: { primary: '#efe9dc', secondary: '#d9d0bd', numbers: '#24272d' },
  sounds: {
    launch: '/tema-sons/lancamento.wav',
    impact: { light: ['/tema-sons/impacto.wav'], heavy: ['/tema-sons/quebrado.wav'] },
    roll: ['/tema-sons/impacto.wav'],
  },
};

test.describe('sons próprios do tema', () => {
  test('o motor agenda os sons do tema e cai no perfil base no arquivo quebrado', async ({
    page,
  }) => {
    const errors: string[] = [];
    const warnings: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
      // O 404 do arquivo quebrado é registrado pelo próprio navegador; é esperado.
      const network = message.text().startsWith('Failed to load resource');
      if (message.type() === 'error' && !network) errors.push(message.text());
      if (message.type() === 'warning') warnings.push(message.text());
    });
    const requested: string[] = [];
    await page.route('**/tema-sons/*', async (route) => {
      const name = new URL(route.request().url()).pathname.split('/').pop()!;
      requested.push(name);
      const file = { 'lancamento.wav': LAUNCH_FILE, 'impacto.wav': IMPACT_FILE }[name];
      if (!file) {
        await route.fulfill({ status: 404, body: 'não existe' });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'audio/wav',
        body: readFileSync(resolve(SOUNDS_DIR, file)),
      });
    });
    await instrument(page);
    await page.goto('/');
    await expect(page.getByTestId('roll-status')).toHaveText('pronto');

    // Áudio ligado: registrar o tema já baixa os sons dele, antes de qualquer gesto.
    await page.evaluate((theme) => {
      const { engine } = (window as unknown as { __3dados: { engine: DiceEngine } }).__3dados;
      engine.registerTheme(theme);
    }, THEME);
    await expect.poll(() => requested.length).toBe(3);

    // O primeiro clique libera o áudio (rolagem com o tema padrão).
    await page.getByTestId('roll-button').click();
    await expect(page.getByTestId('roll-status')).toHaveText('concluída', { timeout: 20_000 });
    await expect(page.getByTestId('audio-state')).toHaveText('tocando');

    // `preloadTheme` aponta o som que falhou.
    const preload = await page.evaluate(async () => {
      const { engine } = (window as unknown as { __3dados: { engine: DiceEngine } }).__3dados;
      try {
        await engine.preloadTheme('sons-e2e');
        return null;
      } catch (error) {
        const { code, details } = error as { code: string; details: { urls: string[] } };
        return { code, urls: details.urls };
      }
    });
    expect(preload).toEqual({ code: 'ASSET_LOAD_FAILED', urls: ['/tema-sons/quebrado.wav'] });

    const brokenWarnings = () =>
      warnings.filter((text) => text.includes('/tema-sons/quebrado.wav')).length;
    // Um aviso no download e outro na nova tentativa pedida por `preloadTheme`.
    expect(brokenWarnings()).toBe(2);

    const before = (await durations(page)).length;
    for (let i = 0; i < 2; i++) {
      const status = await page.evaluate(async () => {
        const { engine } = (window as unknown as { __3dados: { engine: DiceEngine } }).__3dados;
        const outcome = await engine.roll({
          dice: [{ type: 'd6', count: 3, theme: 'sons-e2e' }, { type: 'd20' }],
        }).result;
        return outcome.status;
      });
      expect(status).toBe('completed');
    }

    const played = (await durations(page)).slice(before);
    const expected = await page.evaluate(
      async (files) => {
        const context = new OfflineAudioContext(1, 1, 48_000);
        return Promise.all(
          files.map(async (file) => {
            const data = await (await fetch(`/sounds/${file}`)).arrayBuffer();
            return (await context.decodeAudioData(data)).duration;
          }),
        );
      },
      [LAUNCH_FILE, IMPACT_FILE],
    );
    const count = (duration: number) => played.filter((d) => Math.abs(d - duration) < 0.005).length;
    // O lançamento próprio toca uma vez por rolagem (três d6, um som só).
    expect(count(expected[0]!)).toBe(2);
    // Impactos leves e tombos dos d6 tocam o arquivo do tema.
    expect(count(expected[1]!)).toBeGreaterThan(0);
    // E os outros sons (o d20 do tema padrão, as reservas) continuam tocando.
    expect(played.length).toBeGreaterThan(count(expected[0]!) + count(expected[1]!));

    // As rolagens não avisam de novo: um aviso por URL, não um por rolagem.
    expect(brokenWarnings()).toBe(2);
    expect(errors).toEqual([]);
  });

  test('painel: sons de exemplo entram no tema; URL inválida aponta o campo', async ({ page }) => {
    await instrument(page);
    await page.goto('/');
    await expect(page.getByTestId('roll-status')).toHaveText('pronto');

    await page.getByTestId('theme-sound-launch').fill('data:audio/wav;base64,AAAA');
    await page.getByTestId('theme-sounds-apply').click();
    await expect(page.getByTestId('theme-status')).toHaveText(
      'Tema inválido: sounds.launch: esperada uma URL http(s), blob: ou relativa.',
    );
    let json = JSON.parse(await page.getByTestId('theme-json').inputValue()) as ThemeConfig;
    expect(json.sounds).toBeUndefined();

    await page.getByTestId('theme-sounds-examples').click();
    json = JSON.parse(await page.getByTestId('theme-json').inputValue()) as ThemeConfig;
    expect(json.schemaVersion).toBe(3);
    expect(json.sounds?.launch).toBe('/sounds/bell.wav');
    await expect(page.getByTestId('theme-sound-impact-heavy')).toHaveValue(
      '/sounds/metal-heavy-1.wav /sounds/metal-heavy-2.wav',
    );

    await page.getByTestId('theme-sounds-check').click();
    await expect(page.getByTestId('theme-status')).toHaveText(/Sons e imagens de .* carregados\./);

    // Ouvir é um gesto: libera o áudio e toca cada URL dos campos.
    await page.getByTestId('theme-sounds-listen').click();
    await expect(page.getByTestId('theme-status')).toHaveText('Tocando 7 som(ns) do tema.');
    await expect.poll(async () => (await durations(page)).length).toBe(7);
  });
});
