import { createHash } from 'node:crypto';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  DiceAudio,
  SOUND_PROFILES,
  planRollSounds,
  resolveSoundProfile,
  themeSampleGroup,
  type AudioOptions,
  type SoundEvent,
} from '../../src/audio';
import { D6 } from '../../src/core/dice/d6';
import { D4, D8, D12, D20 } from '../../src/core/dice/platonic';
import { DiceError } from '../../src/core/errors';
import type { RollCompleted, RollOutcome } from '../../src/core/types';
import type { ThemeConfig } from '../../src/customization';
import type { EngineSimulator } from '../../src/integration/engine';
import { createPhysicsSimulator } from '../../src/physics/simulator';
import { createFakeEnvironment, flush, type FakeAudioContext } from '../unit/helpers/fake-audio';
import { createHarness } from './helpers/engine-harness';

let physics: EngineSimulator;
beforeAll(async () => {
  physics = await createPhysicsSimulator();
});
afterEach(() => {
  vi.restoreAllMocks();
});

async function runningAudio(options: AudioOptions = {}, env = createFakeEnvironment()) {
  const audio = new DiceAudio(options, env, { surface: 'wood' });
  await audio.unlock();
  await audio.ready();
  return { audio, env, context: env.contexts[0] as FakeAudioContext };
}

function theme(id: string, extra: Partial<ThemeConfig> = {}): ThemeConfig {
  return {
    schemaVersion: 3,
    id,
    name: id,
    material: 'metal',
    colors: { primary: '#888888', secondary: '#444444', numbers: '#ffffff' },
    ...extra,
  };
}

function values(outcome: RollOutcome) {
  expect(outcome.status).toBe('completed');
  return (outcome as RollCompleted).dice.map(({ dieId, value, faceId }) => ({
    dieId,
    value,
    faceId,
  }));
}

describe('tema sem sounds soa exatamente como antes', () => {
  // Referência gerada com o planejador da 0.10.0 (antes dos sons de tema), com
  // as mesmas gravações: 772 sons, em 6 rolagens de 1 a 20 dados, nas duas
  // superfícies e com os seis perfis.
  const REFERENCE = {
    events: 772,
    sha256: '29fc756ddab9a4baae5204c1072df593e8e64801b8f5aa6c3289d3bcddd32768',
  };

  it('os eventos planejados são idênticos aos da 0.10.0', async () => {
    const types = [D6, D20, D8, D12, D4];
    const hash = createHash('sha256');
    let count = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const n = [1, 3, 8, 20, 12, 5][seed - 1]!;
      const dice = Array.from({ length: n }, (_, i) => ({
        dieId: `die-${i}`,
        definition: types[(i + seed) % types.length]!,
      }));
      const { recording } = await physics.simulate({ dice, area: { width: 26, depth: 15 }, seed });
      for (const surface of ['wood', 'felt'] as const) {
        const events = planRollSounds({
          recording,
          dice: dice.map((die, i) => ({
            ...die,
            // Um tema sem `sounds` (ou com `sounds` vazio) resolve para o perfil base.
            profile: resolveSoundProfile(SOUND_PROFILES[(i + seed) % SOUND_PROFILES.length]!, {}),
          })),
          surface,
          seed: seed * 977,
        });
        count += events.length;
        hash.update(JSON.stringify(events));
      }
    }
    expect(count).toBe(REFERENCE.events);
    expect(hash.digest('hex')).toBe(REFERENCE.sha256);
  });
});

describe('sons do tema no motor', () => {
  const SOUNDS: ThemeConfig['sounds'] = {
    impact: { light: ['/sons/leve.mp3'], heavy: ['/sons/forte-1.mp3', '/sons/forte-2.mp3'] },
    roll: ['/sons/tombo.mp3'],
    settle: ['/sons/parou.mp3'],
    launch: '/sons/lancamento.mp3',
  };

  it('o motor agenda os grupos do tema, com o lançamento por dado e a reserva no perfil base', async () => {
    const { audio, env } = await runningAudio();
    const schedule = vi.spyOn(audio, 'scheduleRoll');
    const { engine, play } = createHarness(physics, { audio });
    engine.registerTheme(theme('proprio', { sounds: SOUNDS }));
    expect(env.fetched).toEqual(
      expect.arrayContaining(['/sons/leve.mp3', '/sons/forte-1.mp3', '/sons/lancamento.mp3']),
    );
    await play(
      engine.roll({
        dice: [
          { type: 'd20', count: 3, theme: 'proprio' },
          { type: 'd6', count: 2 },
        ],
      }),
    );
    const events = schedule.mock.calls[0]![0];
    const launches = events.filter((e) => e.kind === 'launch');
    // Três dados com o mesmo lançamento: um som só, mais o chacoalhar dos d6.
    expect(launches.map((e) => e.group).sort()).toEqual(
      ['launch', themeSampleGroup(['/sons/lancamento.mp3'])].sort(),
    );
    const themed = events.filter((e) => e.group.startsWith('theme:') && e.kind !== 'launch');
    expect(themed.length).toBeGreaterThan(0);
    for (const event of themed) expect(event.fallback!.group).toMatch(/^metal-/);
    // Os d6 com o tema padrão (plástico) seguem com as amostras do perfil.
    const groups = new Set(events.map((e) => e.group));
    expect([...groups].some((group) => group.startsWith('plastic-'))).toBe(true);
  });

  it('o som do tema não muda valores nem trajetórias', async () => {
    const request = { dice: [{ type: 'd20', count: 4, theme: 'x' }] };
    const plain = createHarness(physics, { seed: 4 });
    plain.engine.registerTheme(theme('x'));
    const { audio } = await runningAudio();
    const sounding = createHarness(physics, { seed: 4, audio });
    sounding.engine.registerTheme(theme('x', { sounds: SOUNDS }));
    expect(values(await sounding.play(sounding.engine.roll(request)))).toEqual(
      values(await plain.play(plain.engine.roll(request))),
    );
  });

  it('falha de download ou de decodificação cai no perfil base com um aviso, e a rolagem conclui', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const env = createFakeEnvironment();
    env.failing.add('/sons/forte-1.mp3');
    env.corrupt.add('/sons/leve.mp3');
    const { audio, context } = await runningAudio({}, env);
    const { engine, play } = createHarness(physics, { audio });
    engine.registerTheme(theme('quebrado', { sounds: SOUNDS }));
    await flush();
    for (let i = 0; i < 2; i++) {
      const outcome = await play(
        engine.roll({ dice: [{ type: 'd20', count: 4, theme: 'quebrado' }] }),
      );
      expect(outcome.status).toBe('completed');
    }
    expect(context.audible().length).toBeGreaterThan(0);
    const about = (url: string) => warn.mock.calls.filter(([m]) => String(m).includes(url));
    expect(about('/sons/forte-1.mp3')).toHaveLength(1);
    expect(about('/sons/leve.mp3')).toHaveLength(1);
  });

  it('com o áudio desligado, registrar um tema com sons não baixa nada', async () => {
    const env = createFakeEnvironment();
    const audio = new DiceAudio({ enabled: false }, env, { surface: 'wood' });
    const { engine } = createHarness(physics, { audio });
    engine.registerTheme(theme('mudo', { sounds: SOUNDS }));
    await engine.preloadTheme('mudo');
    expect(env.fetched).toEqual([]);
    engine.audio.setEnabled(true);
    expect(env.fetched).toContain('/sons/tombo.mp3');
  });

  it('preloadTheme espera os sons e informa as URLs de som que falharam', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const env = createFakeEnvironment();
    env.failing.add('/sons/tombo.mp3');
    env.corrupt.add('/sons/parou.mp3');
    const { audio } = await runningAudio({}, env);
    const { engine, renderer } = createHarness(physics, { audio });
    engine.registerTheme(theme('ok', { sounds: { roll: ['/sons/leve.mp3'] } }));
    await expect(engine.preloadTheme('ok')).resolves.toBeUndefined();

    engine.registerTheme(theme('ruim', { sounds: SOUNDS }));
    await expect(engine.preloadTheme('ruim')).rejects.toMatchObject({
      code: 'ASSET_LOAD_FAILED',
      details: { urls: ['/sons/tombo.mp3', '/sons/parou.mp3'], images: [] },
    });

    // Imagens e sons que falham juntos vêm na mesma lista.
    renderer.preloadError = new DiceError('ASSET_LOAD_FAILED', 'x', {
      details: { urls: ['/a.png'] },
    });
    await expect(engine.preloadTheme('ruim')).rejects.toMatchObject({
      code: 'ASSET_LOAD_FAILED',
      details: {
        urls: ['/a.png', '/sons/tombo.mp3', '/sons/parou.mp3'],
        images: ['/a.png'],
        sounds: ['/sons/tombo.mp3', '/sons/parou.mp3'],
      },
    });

    // Depois de corrigidas, uma nova chamada tenta de novo e resolve.
    env.failing.clear();
    env.corrupt.clear();
    renderer.preloadError = undefined;
    await expect(engine.preloadTheme('ruim')).resolves.toBeUndefined();
  });

  it('cancelar interrompe também os sons do tema', async () => {
    const { audio, context } = await runningAudio();
    const { engine, tick } = createHarness(physics, { audio });
    engine.registerTheme(theme('t', { sounds: SOUNDS }));
    await flush();
    const handle = engine.roll({ dice: [{ type: 'd6', count: 6, theme: 't' }] });
    for (let i = 0; i < 10 && audio.getStats().scheduled === 0; i++) await tick();
    expect(audio.getStats().scheduled).toBeGreaterThan(0);
    handle.cancel();
    expect(context.audible()).toHaveLength(0);
  });

  it('o limite de vozes vale com 20 dados de tema com sons', async () => {
    const { audio, context } = await runningAudio({ maxVoices: 6 });
    const schedule = vi.spyOn(audio, 'scheduleRoll');
    const { engine, play } = createHarness(physics, { audio });
    engine.registerTheme(theme('muitos', { sounds: SOUNDS }));
    await flush();
    await play(engine.roll({ dice: [{ type: 'd6', count: 20, theme: 'muitos' }] }));
    const events: SoundEvent[] = schedule.mock.calls[0]![0] as SoundEvent[];
    expect(events.filter((e) => e.group.startsWith('theme:')).length).toBeGreaterThan(6);
    expect(context.maxConcurrent()).toBeLessThanOrEqual(6);
  });
});
