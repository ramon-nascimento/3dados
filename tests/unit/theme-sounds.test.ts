import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DiceAudio,
  MAX_SOUND_SECONDS,
  THEME_LAUNCH_GAIN,
  impactSound,
  planRollSounds,
  resolveSoundProfile,
  sampleGroupSize,
  themeGroupUrls,
  themeSampleGroup,
  type AudioOptions,
  type ResolvedSoundProfile,
  type SoundEvent,
  type SoundProfile,
} from '../../src/audio';
import { D6 } from '../../src/core/dice/d6';
import { createSeededRandomSource } from '../../src/core/random';
import { quatMultiply, type Quat } from '../../src/core/math';
import type { DieTrajectory, SimulationRecording } from '../../src/core/trajectory';
import { createFakeEnvironment, flush, type FakeAudioContext } from './helpers/fake-audio';

afterEach(() => {
  vi.restoreAllMocks();
});

/** Trajetória de um d6 que gira em torno de um eixo, apoiado na mesa. */
function tumblingCube(angles: readonly number[]): DieTrajectory {
  const positions = new Float32Array(angles.length * 3);
  const rotations = new Float32Array(angles.length * 4);
  angles.forEach((angle, frame) => {
    const q: Quat = { x: 0, y: 0, z: Math.sin(angle / 2), w: Math.cos(angle / 2) };
    const lowest = Math.min(
      ...D6.vertices.map(
        (v) =>
          quatMultiply(quatMultiply(q, { ...v, w: 0 }), { x: -q.x, y: -q.y, z: -q.z, w: q.w }).y,
      ),
    );
    positions.set([0, -lowest, 0], frame * 3);
    rotations.set([q.x, q.y, q.z, q.w], frame * 4);
  });
  return { dieId: 'd', positions, rotations, settledStep: angles.length - 1 };
}

// Dois dados: "a" tomba uma vez (um som de tombo) e os dois batem na mesa e entre si.
const quarter = Array.from({ length: 31 }, (_, i) => (i / 30) * (Math.PI / 2));
const still = Array(61).fill(0) as number[];
const recording: SimulationRecording = {
  timestep: 1 / 120,
  stepCount: 60,
  dice: [
    {
      ...tumblingCube([...quarter, ...Array<number>(30).fill(Math.PI / 2)]),
      dieId: 'a',
      settledStep: 50,
    },
    { ...tumblingCube(still), dieId: 'b', settledStep: 55 },
  ],
  collisions: [
    { step: 2, dieId: 'a', otherDieId: null, intensity: 0.8 },
    { step: 2, dieId: 'b', otherDieId: null, intensity: 0.1 },
    { step: 20, dieId: 'b', otherDieId: 'a', intensity: 0.3 },
  ],
};

const SOUNDS = {
  impact: { light: ['/leve-1.mp3', '/leve-2.mp3'], heavy: ['/forte.mp3'] },
  roll: ['/tombo.mp3'],
  settle: ['/parou.mp3'],
};

function plan(
  profiles: readonly ResolvedSoundProfile[],
  surface: 'wood' | 'felt' = 'wood',
  seed = 5,
  input: SimulationRecording = recording,
): SoundEvent[] {
  return planRollSounds({
    recording: input,
    dice: input.dice.map((trajectory, i) => ({
      dieId: trajectory.dieId,
      definition: D6,
      profile: profiles[i % profiles.length]!,
    })),
    surface,
    seed,
  });
}

const byKind = (events: readonly SoundEvent[], kind: SoundEvent['kind']) =>
  events.filter((event) => event.kind === kind);

describe('perfil resolvido', () => {
  it('sem sons de tema, é o perfil base', () => {
    const metal = resolveSoundProfile('metal');
    expect(metal).toMatchObject({
      base: 'metal',
      impactLight: { group: 'metal-light', rate: 1, gain: 0.7, custom: false },
      impactHeavy: { group: 'metal-heavy', custom: false },
      roll: { group: 'metal-light' },
      settle: { group: 'metal-light' },
      felt: { group: 'felt', rate: 0.85, gain: 0.7 },
    });
    expect(metal.launch).toBeUndefined();
    // O cristal segue usando as amostras de vidro, mais agudas.
    expect(resolveSoundProfile('crystal').impactLight).toMatchObject({
      group: 'glass-light',
      rate: 1.3,
    });
  });

  it('cada grupo do tema substitui o do perfil, grupo a grupo; o que falta vem da base', () => {
    const profile = resolveSoundProfile('wood', { impact: { heavy: ['/forte.mp3'] }, gain: 0.5 });
    expect(profile.impactHeavy).toEqual({
      group: themeSampleGroup(['/forte.mp3']),
      rate: 1,
      gain: 0.5,
      custom: true,
    });
    expect(profile.impactLight).toMatchObject({ group: 'wood-light', gain: 0.9, custom: false });
    expect(profile.roll.group).toBe('wood-light');
    expect(profile.settle.group).toBe('wood-light');
    expect(profile.launch).toBeUndefined();
  });

  it('o registro dos grupos dá o tamanho dos embutidos e dos de tema', () => {
    expect(sampleGroupSize('plastic-light')).toBe(3);
    expect(sampleGroupSize('launch')).toBe(2);
    expect(sampleGroupSize('bell')).toBe(1);
    const group = themeSampleGroup(['/a.mp3', 'https://x.test/b.wav?v=1']);
    expect(sampleGroupSize(group)).toBe(2);
    expect(themeGroupUrls(group)).toEqual(['/a.mp3', 'https://x.test/b.wav?v=1']);
    expect(themeGroupUrls('metal-light')).toBeUndefined();
    expect(sampleGroupSize('nada')).toBe(0);
    expect(sampleGroupSize('constructor')).toBe(0);
  });
});

describe('planejamento com sons de tema', () => {
  const metal = resolveSoundProfile('metal');
  const themed = resolveSoundProfile('metal', SOUNDS);

  it('um tema sem sounds produz os mesmos eventos que o perfil base', () => {
    const none = resolveSoundProfile('metal', {});
    expect(plan([none])).toEqual(plan([metal]));
    expect(plan([resolveSoundProfile('metal', { gain: 2 })])).toEqual(plan([metal]));
  });

  it('os grupos do tema tocam no lugar dos do perfil, com reserva no perfil base', () => {
    const events = plan([themed, metal]);
    const impacts = byKind(events, 'impact');
    // "a" bate forte com o tema; "b" (sem tema) bate leve com o metal.
    expect(impacts[0]).toMatchObject({ dieId: 'a', group: themeSampleGroup(['/forte.mp3']) });
    expect(impacts[0]!.fallback).toMatchObject({ group: 'metal-heavy' });
    expect(impacts[1]).toMatchObject({ dieId: 'b', group: 'metal-light' });
    expect(impacts[1]!.fallback).toBeUndefined();
    const roll = byKind(events, 'roll');
    expect(roll.length).toBeGreaterThan(0);
    for (const event of roll) {
      expect(event).toMatchObject({ dieId: 'a', group: themeSampleGroup(['/tombo.mp3']) });
      expect(event.fallback).toMatchObject({ group: 'metal-light' });
    }
    const settle = byKind(events, 'settle');
    expect(settle.find((e) => e.dieId === 'a')!.group).toBe(themeSampleGroup(['/parou.mp3']));
    expect(settle.find((e) => e.dieId === 'b')!.group).toBe('metal-light');
  });

  it('só o grupo definido muda; os outros eventos ficam iguais aos do perfil base', () => {
    const onlyHeavy = resolveSoundProfile('metal', { impact: { heavy: ['/forte.mp3'] } });
    const base = plan([metal]);
    const mixed = plan([onlyHeavy]);
    expect(mixed).toHaveLength(base.length);
    mixed.forEach((event, i) => {
      if (event.group.startsWith('theme:')) {
        expect(base[i]!.group).toBe('metal-heavy');
        expect(event.fallback).toEqual({
          group: 'metal-heavy',
          variant: event.variant % 3,
          gain: base[i]!.gain,
          rate: base[i]!.rate,
        });
      } else {
        expect(event).toEqual(base[i]);
      }
    });
  });

  it('o som do tema vale no feltro, inclusive contra a mesa; o do perfil vira o baque', () => {
    const events = plan([themed, metal], 'felt');
    const impacts = byKind(events, 'impact');
    expect(impacts[0]!.group).toBe(themeSampleGroup(['/forte.mp3']));
    expect(impacts[0]!.fallback!.group).toBe('felt');
    expect(impacts[1]!.group).toBe('felt');
    for (const event of byKind(events, 'roll')) {
      expect(event.group).toBe(themeSampleGroup(['/tombo.mp3']));
      expect(event.fallback!.group).toBe('felt');
    }
  });

  it('o ganho do tema vale só para os sons do tema', () => {
    const loud = resolveSoundProfile('metal', { ...SOUNDS, gain: 2 });
    const normal = plan([resolveSoundProfile('metal', { ...SOUNDS, gain: 1 }), metal]);
    const louder = plan([loud, metal]);
    louder.forEach((event, i) => {
      if (event.group.startsWith('theme:')) {
        expect(event.gain).toBeCloseTo(normal[i]!.gain * 2, 10);
        // A reserva toca com o ganho do perfil base, não com o do tema.
        expect(event.fallback!.gain).toBeCloseTo(normal[i]!.fallback!.gain, 10);
      } else {
        expect(event).toEqual(normal[i]);
      }
    });
    // Os sons do tema tocam na altura original (sem o fator do perfil).
    const crystal = plan([resolveSoundProfile('crystal', SOUNDS)]);
    const heavy = byKind(crystal, 'impact')[0]!;
    expect(heavy.rate).toBeLessThan(1.1);
    expect(heavy.fallback!.rate).toBeGreaterThan(1.2);
  });

  it('é determinístico com sons de tema: mesma gravação e semente, mesmos sons', () => {
    const profiles = [themed, resolveSoundProfile('glass', { roll: ['/a', '/b', '/c', '/d'] })];
    const a = plan(profiles, 'wood', 9);
    expect(plan(profiles, 'wood', 9)).toEqual(a);
    expect(plan(profiles, 'wood', 10)).not.toEqual(a);
    // A variação sorteada cabe no grupo do tema.
    for (const event of a) expect(event.variant).toBeLessThan(sampleGroupSize(event.group));
  });

  it('o impacto avulso usa o perfil resolvido', () => {
    const rng = createSeededRandomSource(1);
    const sound = impactSound(themed, 'wood', 0.9, 'surface', rng);
    expect(sound.group).toBe(themeSampleGroup(['/forte.mp3']));
    expect(sound.fallback!.group).toBe('metal-heavy');
    expect(impactSound('metal', 'wood', 0.9, 'surface', createSeededRandomSource(1)).group).toBe(
      'metal-heavy',
    );
  });
});

describe('lançamento por dado', () => {
  /** Gravação de `n` dados parados, sem colisões: só sons de lançamento e de estabilização. */
  function quiet(n: number): SimulationRecording {
    return {
      timestep: 1 / 120,
      stepCount: 60,
      dice: Array.from({ length: n }, (_, i) => ({
        ...tumblingCube(still),
        dieId: `d${i}`,
        settledStep: 40,
      })),
      collisions: [],
    };
  }
  const launching = (url: string, base: SoundProfile = 'plastic') =>
    resolveSoundProfile(base, { launch: url });
  const plastic = resolveSoundProfile('plastic');

  it('toca uma vez por som distinto, com o primeiro dado que o usa', () => {
    const events = plan(
      [launching('/fogo.mp3'), launching('/gelo.mp3'), launching('/fogo.mp3'), plastic],
      'wood',
      3,
      quiet(4),
    );
    const launches = byKind(events, 'launch');
    expect(launches.map((e) => [e.group, e.dieId])).toEqual([
      ['launch', undefined],
      [themeSampleGroup(['/fogo.mp3']), 'd0'],
      [themeSampleGroup(['/gelo.mp3']), 'd1'],
    ]);
    // Com o chacoalhar tocando, um lançamento próprio que falhe só fica mudo.
    expect(launches[1]!.fallback).toBeUndefined();
    expect(launches.every((e) => e.timeMs === 0)).toBe(true);
  });

  it('com todos os dados com som próprio, o chacoalhar padrão não toca', () => {
    const events = plan([launching('/fogo.mp3'), launching('/fogo.mp3')], 'wood', 3, quiet(2));
    const launches = byKind(events, 'launch');
    expect(launches).toHaveLength(1);
    expect(launches[0]!.group).toBe(themeSampleGroup(['/fogo.mp3']));
    // Sem o chacoalhar, a reserva do lançamento próprio é o chacoalhar.
    expect(launches[0]!.fallback).toMatchObject({ group: 'launch', variant: 0 });
  });

  it('é atenuado pela quantidade de sons de lançamento da rolagem', () => {
    const gainOf = (urls: string[]) => {
      const events = plan(
        urls.map((url) => launching(url)),
        'wood',
        3,
        quiet(urls.length),
      );
      return byKind(events, 'launch')[0]!.gain;
    };
    const one = gainOf(['/1']);
    const two = gainOf(['/1', '/2']);
    const four = gainOf(['/1', '/2', '/3', '/4']);
    expect(one).toBeCloseTo(THEME_LAUNCH_GAIN, 10);
    expect(two).toBeCloseTo(THEME_LAUNCH_GAIN / Math.SQRT2, 10);
    expect(four).toBeCloseTo(THEME_LAUNCH_GAIN / 2, 10);
    // O mesmo som repetido em vários dados não soma: continua um som só.
    expect(gainOf(['/1', '/1', '/1'])).toBeCloseTo(one, 10);
    // O ganho do tema multiplica.
    const halved = plan(
      [resolveSoundProfile('plastic', { launch: '/1', gain: 0.5 })],
      'wood',
      3,
      quiet(1),
    );
    expect(byKind(halved, 'launch')[0]!.gain).toBeCloseTo(THEME_LAUNCH_GAIN * 0.5, 10);
  });

  it('o chacoalhar fica com o volume dos dados que ainda o usam', () => {
    const all = byKind(plan([plastic], 'wood', 3, quiet(10)), 'launch')[0]!;
    const mixed = byKind(plan([plastic, launching('/1')], 'wood', 3, quiet(10)), 'launch').find(
      (e) => e.group === 'launch',
    )!;
    expect(all.gain).toBeCloseTo(0.25 + 0.03 * 10, 10);
    expect(mixed.gain).toBeCloseTo(0.25 + 0.03 * 5, 10);
  });
});

// --- Reprodutor -------------------------------------------------------------

/** Duração dos sons de tema decodificados pelo ambiente falso: distinta da síntese. */
const THEME_DURATION = 0.777;

async function running(options: AudioOptions = {}, env = createFakeEnvironment()) {
  env.contexts.length = 0;
  const player = new DiceAudio(options, env, { surface: 'wood' });
  await player.unlock();
  const context = env.contexts[0]!;
  context.decodedDuration = THEME_DURATION;
  await player.ready();
  return { player, env, context };
}

/** Evento de um som de tema, com a reserva no plástico leve. */
function themeEvent(url: string, timeMs = 0, gain = 0.5): SoundEvent {
  return {
    timeMs,
    kind: 'impact',
    group: themeSampleGroup([url]),
    variant: 0,
    gain,
    rate: 1,
    dieId: 'a',
    fallback: { group: 'plastic-light', variant: 0, gain: gain / 2, rate: 1.1 },
  };
}

function themeSources(context: FakeAudioContext) {
  return context.audible().filter((source) => source.buffer!.duration === THEME_DURATION);
}

describe('banco com os sons do tema', () => {
  it('com o áudio desligado não baixa nada; ao ligar, baixa', () => {
    const env = createFakeEnvironment();
    const player = new DiceAudio({ enabled: false }, env, { surface: 'wood' });
    player.setThemeSounds('t', ['/a.mp3', '/b.mp3']);
    expect(env.fetched).toEqual([]);
    player.setEnabled(true);
    expect(env.fetched.sort()).toEqual(['/a.mp3', '/b.mp3']);
    expect(env.contexts).toHaveLength(0);
  });

  it('ligado, baixa ao registrar e decodifica no desbloqueio; o som do tema toca', async () => {
    const env = createFakeEnvironment({
      configure: (context) => (context.decodedDuration = THEME_DURATION),
    });
    const player = new DiceAudio({}, env, { surface: 'wood' });
    player.setThemeSounds('t', ['/a.mp3']);
    expect(env.fetched).toEqual(['/a.mp3']);
    await flush();
    void player.unlock();
    await player.ready();
    // A rolagem logo depois do desbloqueio já ouve o som do tema.
    player.scheduleRoll([themeEvent('/a.mp3')]);
    const context = env.contexts[0]!;
    expect(themeSources(context)).toHaveLength(1);
    expect(context.gains.at(-1)!.gain.value).toBe(0.5);
  });

  it('registrado depois do desbloqueio, baixa e decodifica na hora', async () => {
    const { player, env, context } = await running();
    player.setThemeSounds('t', ['/depois.mp3']);
    await flush();
    player.scheduleRoll([themeEvent('/depois.mp3')]);
    expect(env.fetched).toContain('/depois.mp3');
    expect(themeSources(context)).toHaveLength(1);
  });

  it('o mesmo arquivo em dois temas é baixado uma vez; sem uso, é descartado', async () => {
    const { player, env, context } = await running();
    player.setThemeSounds('t1', ['/x.mp3']);
    player.setThemeSounds('t2', ['/x.mp3']);
    await flush();
    expect(env.fetched.filter((url) => url === '/x.mp3')).toHaveLength(1);
    player.setThemeSounds('t1', []);
    player.setThemeSounds('t2', []);
    // Descartado: o evento cai na reserva.
    player.scheduleRoll([themeEvent('/x.mp3')]);
    expect(themeSources(context)).toHaveLength(0);
    expect(context.audible()).toHaveLength(1);
    // De volta em um tema, é baixado de novo.
    player.setThemeSounds('t1', ['/x.mp3']);
    expect(env.fetched.filter((url) => url === '/x.mp3')).toHaveLength(2);
  });

  it('download que falha cai no perfil base, com um aviso por URL, e a rolagem segue', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const env = createFakeEnvironment();
    env.failing.add('/quebrado.mp3');
    const { player, context } = await running({}, env);
    player.setThemeSounds('t', ['/quebrado.mp3', '/bom.mp3']);
    await flush();
    for (let roll = 0; roll < 2; roll++) {
      player.scheduleRoll([themeEvent('/quebrado.mp3'), themeEvent('/bom.mp3', 100)]);
    }
    expect(themeSources(context)).toHaveLength(2);
    // As duas reservas tocam o plástico leve, com o ganho e a altura da reserva.
    const fallbacks = context.audible().filter((s) => s.buffer!.duration !== THEME_DURATION);
    expect(fallbacks).toHaveLength(2);
    expect(fallbacks.every((s) => s.playbackRate.value === 1.1)).toBe(true);
    const warnings = warn.mock.calls.filter(([m]) => String(m).includes('/quebrado.mp3'));
    expect(warnings).toHaveLength(1);
    expect(String(warnings[0]![0])).toMatch(/não pôde ser baixado; usando o som do perfil base/);
  });

  it('arquivo que não decodifica cai no perfil base, com um aviso', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const env = createFakeEnvironment();
    env.corrupt.add('/ruim.mp3');
    const { player, context } = await running({}, env);
    player.setThemeSounds('t', ['/ruim.mp3']);
    await flush();
    player.scheduleRoll([themeEvent('/ruim.mp3'), themeEvent('/ruim.mp3', 200)]);
    expect(themeSources(context)).toHaveLength(0);
    expect(context.audible()).toHaveLength(2);
    expect(
      warn.mock.calls.filter(([m]) => String(m).includes('não pôde ser decodificado')),
    ).toHaveLength(1);
  });

  it('um som de tema sem reserva que não carregou é ignorado, sem erro', async () => {
    const env = createFakeEnvironment();
    env.failing.add('/x.mp3');
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { player, context } = await running({}, env);
    player.setThemeSounds('t', ['/x.mp3']);
    await flush();
    const bare: SoundEvent = themeEvent('/x.mp3');
    delete bare.fallback;
    player.scheduleRoll([bare]);
    expect(context.audible()).toHaveLength(0);
    expect(player.getStats().skipped).toBe(1);
  });

  it(`um som de mais de ${MAX_SOUND_SECONDS} s toca só até o limite, com um aviso`, async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const env = createFakeEnvironment();
    env.long.add('/longo.mp3');
    const { player, context } = await running({}, env);
    player.setThemeSounds('t', ['/longo.mp3']);
    await flush();
    player.scheduleRoll([{ ...themeEvent('/longo.mp3'), rate: 2 }]);
    const [source] = context.audible();
    expect(source!.buffer!.duration).toBe(60);
    expect(source!.endTime - source!.startTime!).toBeCloseTo(MAX_SOUND_SECONDS / 2, 6);
    // Uma rampa no fim, para não estalar.
    const ramp = context.gains.at(-1)!.gain.automation.at(-1)!;
    expect(ramp).toMatchObject({ type: 'ramp', value: 0 });
    expect(ramp.time).toBeCloseTo(source!.endTime, 6);
    expect(warn.mock.calls.filter(([m]) => String(m).includes('/longo.mp3'))).toHaveLength(1);
  });

  it('o limite de vozes vale para os sons de tema', async () => {
    const { player, context } = await running({ maxVoices: 3 });
    player.setThemeSounds('t', ['/a.mp3', '/b.mp3']);
    await flush();
    player.scheduleRoll(
      Array.from({ length: 12 }, (_, i) =>
        themeEvent(i % 2 ? '/a.mp3' : '/b.mp3', i * 30, 0.2 + (i % 5) * 0.1),
      ),
    );
    expect(themeSources(context).length).toBeGreaterThan(0);
    expect(context.maxConcurrent()).toBeLessThanOrEqual(3);
    const stats = player.getStats();
    expect(stats.dropped + stats.stolen).toBeGreaterThan(0);
  });

  it('stopAll interrompe os sons de tema tocando e agendados', async () => {
    const { player, context } = await running();
    player.setThemeSounds('t', ['/a.mp3']);
    await flush();
    player.scheduleRoll([themeEvent('/a.mp3'), themeEvent('/a.mp3', 600)]);
    expect(themeSources(context)).toHaveLength(2);
    player.stopAll();
    expect(context.audible()).toHaveLength(0);
  });

  it('loadThemeSounds informa as URLs que falharam e tenta de novo as que falharam', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const env = createFakeEnvironment();
    env.failing.add('/falta.mp3');
    env.corrupt.add('/ruim.mp3');
    const { player } = await running({}, env);
    player.setThemeSounds('t', ['/ok.mp3', '/falta.mp3', '/ruim.mp3']);
    expect(await player.loadThemeSounds(['/ok.mp3', '/falta.mp3', '/ruim.mp3'])).toEqual([
      '/falta.mp3',
      '/ruim.mp3',
    ]);
    env.failing.delete('/falta.mp3');
    env.corrupt.delete('/ruim.mp3');
    expect(await player.loadThemeSounds(['/ok.mp3', '/falta.mp3', '/ruim.mp3'])).toEqual([]);
    expect(env.fetched.filter((url) => url === '/ok.mp3')).toHaveLength(1);
    expect(warn).toHaveBeenCalledTimes(2);
  });

  it('loadThemeSounds com o áudio desligado não baixa nada; antes do gesto, só baixa', async () => {
    const off = createFakeEnvironment();
    const silent = new DiceAudio({ enabled: false }, off, { surface: 'wood' });
    expect(await silent.loadThemeSounds(['/a.mp3'])).toEqual([]);
    expect(off.fetched).toEqual([]);

    const locked = createFakeEnvironment();
    locked.failing.add('/b.mp3');
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const waiting = new DiceAudio({}, locked, { surface: 'wood' });
    expect(await waiting.loadThemeSounds(['/a.mp3', '/b.mp3'])).toEqual(['/b.mp3']);
    expect(locked.contexts).toHaveLength(0);
  });

  it('destroy descarta os sons do tema', async () => {
    const { player, env } = await running();
    player.setThemeSounds('t', ['/a.mp3']);
    player.dispose();
    player.setThemeSounds('t', ['/b.mp3']);
    await flush();
    expect(env.fetched).not.toContain('/b.mp3');
  });
});
