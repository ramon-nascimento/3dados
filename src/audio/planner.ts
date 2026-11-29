import type { DieDefinition } from '../core/die-definition';
import {
  createSeededRandomSource,
  randomFloat,
  randomInt,
  type RandomSource,
} from '../core/random';
import type { SimulationRecording } from '../core/trajectory';
import type { DieId } from '../core/types';
import {
  crowdAttenuation,
  dbToGain,
  intensityToGain,
  repeatAttenuation,
  semitonesToRate,
} from './gain';
import {
  resolveSoundProfile,
  sampleGroupSize,
  type ResolvedSoundProfile,
  type SampleGroup,
  type SoundProfile,
  type SoundVoice,
  type Surface,
} from './profiles';
import { findRollingContacts } from './rolling';

export type SoundKind = 'launch' | 'impact' | 'roll' | 'settle';

/** Um som agendado em relação ao início da animação. */
export interface SoundEvent {
  /** Instante, em milissegundos desde o primeiro quadro. */
  timeMs: number;
  kind: SoundKind;
  group: SampleGroup;
  /** Qual variação do grupo tocar. */
  variant: number;
  /** Ganho linear, antes do volume geral. */
  gain: number;
  /** Velocidade de reprodução (altura). */
  rate: number;
  /**
   * Dado que produziu o som. Ausente no chacoalhar padrão do lançamento; no
   * lançamento próprio de um tema, o primeiro dado com aquele som.
   */
  dieId?: DieId;
  /**
   * Reserva de um som de tema: o que tocar, do perfil base, se o arquivo do
   * tema não estiver carregado (falhou, não decodificou ou ainda não chegou).
   * Ausente nos sons do perfil base e no lançamento próprio quando o
   * chacoalhar padrão também toca.
   */
  fallback?: SoundFallback;
}

/** Som do perfil base que substitui um som de tema que não carregou. */
export interface SoundFallback {
  group: SampleGroup;
  variant: number;
  gain: number;
  rate: number;
}

export interface RollSoundDie {
  dieId: DieId;
  definition: DieDefinition;
  /** Perfil resolvido: o perfil base com os grupos do tema (`resolveSoundProfile`). */
  profile: ResolvedSoundProfile;
}

export interface RollSoundInput {
  recording: SimulationRecording;
  /** Na mesma ordem de `recording.dice`. */
  dice: readonly RollSoundDie[];
  surface: Surface;
  /** Semente das variações. Não é o RNG dos valores. */
  seed: number;
}

/** A partir desta intensidade o impacto usa as amostras fortes. */
export const HEAVY_INTENSITY = 0.35;
/** Velocidade de referência dos tombos: a mesma ordem do lançamento (`throwSpeed`). */
const ROLL_REFERENCE_SPEED = 35;
/** Os tombos soam mais baixo que os impactos de mesma velocidade. */
const ROLL_GAIN = 0.55;
/** Som de estabilização: o último assentar do dado, quando ele chega quieto. */
const SETTLE_INTENSITY = 0.06;
const SETTLE_GAIN = 0.5;
/** Só há som de estabilização se o dado estiver quieto há este tempo. */
const SETTLE_QUIET_MS = 120;
/** Um tombo a menos disto de um impacto do mesmo dado é o próprio impacto. */
const ROLL_MERGE_STEPS = 3;
/** Sons abaixo deste ganho são descartados antes de ocupar uma voz (−48 dB). */
export const MIN_EVENT_GAIN = dbToGain(-48);
/** Variação aleatória de altura e de ganho, para que repetições não soem idênticas. */
const PITCH_JITTER_SEMITONES = 0.8;
const GAIN_JITTER_DB = 1.5;
/**
 * Ganho do lançamento próprio de um tema, antes da atenuação pela quantidade
 * de sons de lançamento da rolagem (n^−0,5) e do ganho do tema.
 */
export const THEME_LAUNCH_GAIN = 0.6;

interface Candidate {
  step: number;
  kind: Exclude<SoundKind, 'launch'>;
  dieIndex: number;
  otherIndex?: number;
  againstSurface: boolean;
  intensity: number;
}

function jitter(rng: RandomSource, amplitude: number): number {
  return (randomFloat(rng) * 2 - 1) * amplitude;
}

function variantOf(rng: RandomSource, group: SampleGroup): number {
  return randomInt(rng, sampleGroupSize(group));
}

/** Voz do perfil base para um contato, sem os grupos do tema. */
function baseVoiceFor(
  profile: ResolvedSoundProfile,
  surface: Surface,
  candidate: Candidate,
): SoundVoice {
  // No feltro, o contato com a mesa é um baque abafado; a altura vem do material.
  if (candidate.againstSurface && surface === 'felt') return profile.felt;
  const heavy = candidate.kind === 'impact' && candidate.intensity >= HEAVY_INTENSITY;
  const base = resolveSoundProfile(profile.base);
  return heavy ? base.impactHeavy : base.impactLight;
}

/**
 * Voz de um contato: o grupo do tema para aquele tipo de som, se houver (em
 * qualquer superfície); senão, a do perfil base, que no feltro é o baque
 * abafado.
 */
function voicingFor(
  profile: ResolvedSoundProfile,
  surface: Surface,
  candidate: Candidate,
): SoundVoice {
  const heavy = candidate.kind === 'impact' && candidate.intensity >= HEAVY_INTENSITY;
  const voice =
    candidate.kind === 'roll'
      ? profile.roll
      : candidate.kind === 'settle'
        ? profile.settle
        : heavy
          ? profile.impactHeavy
          : profile.impactLight;
  if (voice.custom) return voice;
  if (candidate.againstSurface && surface === 'felt') return profile.felt;
  return voice;
}

/** Reserva de um som de tema: a voz do perfil base, na variação equivalente. */
function fallbackFor(
  base: SoundVoice,
  variant: number,
  common: number,
  gainJitter: number,
  pitch: number,
): SoundFallback {
  const size = sampleGroupSize(base.group);
  return {
    group: base.group,
    variant: size > 0 ? variant % size : 0,
    gain: common * base.gain * gainJitter,
    rate: base.rate * pitch,
  };
}

/**
 * Um impacto avulso, fora de uma rolagem: usado para testar perfis (painel de
 * áudio) e por aplicações que queiram o som de um dado sem rolá-lo.
 */
export function impactSound(
  profile: SoundProfile | ResolvedSoundProfile,
  surface: Surface,
  intensity: number,
  against: 'surface' | 'die',
  rng: RandomSource,
): Omit<SoundEvent, 'timeMs'> {
  const resolved = typeof profile === 'string' ? resolveSoundProfile(profile) : profile;
  const candidate: Candidate = {
    step: 0,
    kind: 'impact',
    dieIndex: 0,
    againstSurface: against === 'surface',
    intensity,
  };
  const voice = voicingFor(resolved, surface, candidate);
  const variant = variantOf(rng, voice.group);
  const pitch = semitonesToRate(jitter(rng, PITCH_JITTER_SEMITONES));
  const common = intensityToGain(intensity);
  return {
    kind: 'impact',
    group: voice.group,
    variant,
    gain: common * voice.gain,
    rate: voice.rate * pitch,
    ...(voice.custom
      ? {
          fallback: fallbackFor(
            baseVoiceFor(resolved, surface, candidate),
            variant,
            common,
            1,
            pitch,
          ),
        }
      : {}),
  };
}

/**
 * Transforma a gravação de uma simulação na lista de sons da rolagem.
 *
 * Considera o material de cada dado, a superfície, a intensidade de cada
 * contato, quantos dados estão em movimento naquele instante e o intervalo
 * desde o som anterior do mesmo dado. É puro e determinístico: a mesma
 * gravação e a mesma semente dão os mesmos sons. O limite de vozes é
 * aplicado depois, na reprodução, onde se sabe a duração real de cada som.
 */
export function planRollSounds(input: RollSoundInput): SoundEvent[] {
  const { recording, dice, surface } = input;
  const rng = createSeededRandomSource((input.seed ^ 0x2545f491) >>> 0);
  const stepMs = recording.timestep * 1000;
  const indexOf = new Map(dice.map((die, i) => [die.dieId, i]));
  const events: SoundEvent[] = [];

  // Lançamento: o chacoalhar dos dados saindo da mão, mais alto com mais dados.
  // Os dados com lançamento próprio do tema não entram no chacoalhar; se
  // todos têm, ele não toca.
  const shaking = dice.filter((die) => die.profile.launch === undefined).length;
  const shake = shaking > 0 || dice.length === 0;
  const launch: SampleGroup = 'launch';
  const shakeGain = (count: number) => Math.min(0.6, 0.25 + 0.03 * count);
  if (shake) {
    events.push({
      timeMs: 0,
      kind: 'launch',
      group: launch,
      variant: variantOf(rng, launch),
      gain: shakeGain(shaking),
      rate: semitonesToRate(jitter(rng, PITCH_JITTER_SEMITONES)),
    });
  }
  // Lançamento próprio: uma vez por som distinto, nunca repetido entre dados
  // da mesma rolagem, e mais baixo quanto mais sons de lançamento tocam juntos.
  const themeLaunches = new Map<SampleGroup, { voice: SoundVoice; dieId: DieId; count: number }>();
  for (const die of dice) {
    const voice = die.profile.launch;
    if (!voice) continue;
    const known = themeLaunches.get(voice.group);
    if (known) known.count++;
    else themeLaunches.set(voice.group, { voice, dieId: die.dieId, count: 1 });
  }
  const launchCount = themeLaunches.size + (shake ? 1 : 0);
  for (const { voice, dieId, count } of themeLaunches.values()) {
    const variant = variantOf(rng, voice.group);
    const pitch = semitonesToRate(jitter(rng, PITCH_JITTER_SEMITONES));
    events.push({
      timeMs: 0,
      kind: 'launch',
      group: voice.group,
      variant,
      gain: THEME_LAUNCH_GAIN * launchCount ** -0.5 * voice.gain,
      rate: voice.rate * pitch,
      dieId,
      // Com o chacoalhar tocando, um lançamento próprio que falhe só fica mudo.
      ...(shake
        ? {}
        : { fallback: { group: launch, variant: 0, gain: shakeGain(count), rate: pitch } }),
    });
  }

  const candidates: Candidate[] = [];
  const surfaceSteps = dice.map(() => [] as number[]);
  for (const collision of recording.collisions) {
    const dieIndex = indexOf.get(collision.dieId);
    if (dieIndex === undefined) continue;
    const otherIndex =
      collision.otherDieId === null ? undefined : indexOf.get(collision.otherDieId);
    const againstSurface = collision.otherDieId === null;
    if (againstSurface) surfaceSteps[dieIndex]!.push(collision.step);
    candidates.push({
      step: collision.step,
      kind: 'impact',
      dieIndex,
      ...(otherIndex === undefined ? {} : { otherIndex }),
      againstSurface,
      intensity: collision.intensity,
    });
  }

  dice.forEach((die, dieIndex) => {
    const trajectory = recording.dice[dieIndex];
    if (!trajectory) return;
    for (const contact of findRollingContacts(trajectory, die.definition, recording.timestep)) {
      const nearImpact = surfaceSteps[dieIndex]!.some(
        (step) => Math.abs(step - contact.step) <= ROLL_MERGE_STEPS,
      );
      if (nearImpact) continue;
      candidates.push({
        step: contact.step,
        kind: 'roll',
        dieIndex,
        againstSurface: true,
        intensity: Math.min(contact.speed / ROLL_REFERENCE_SPEED, 1),
      });
    }
    candidates.push({
      step: trajectory.settledStep,
      kind: 'settle',
      dieIndex,
      againstSurface: true,
      intensity: SETTLE_INTENSITY,
    });
  });

  // Ordem estável: por passo e, no mesmo passo, impactos antes de tombos.
  const kindOrder = { impact: 0, roll: 1, settle: 2 } as const;
  candidates.sort((a, b) => a.step - b.step || kindOrder[a.kind] - kindOrder[b.kind]);

  const settledSteps = recording.dice.map((trajectory) => trajectory.settledStep);
  const lastSoundMs = dice.map(() => -Infinity);

  for (const candidate of candidates) {
    const timeMs = candidate.step * stepMs;
    const die = dice[candidate.dieIndex]!;
    const sinceLast = timeMs - lastSoundMs[candidate.dieIndex]!;

    if (candidate.kind === 'settle' && sinceLast < SETTLE_QUIET_MS) continue;

    const moving = settledSteps.filter((settled) => settled > candidate.step).length;
    const kindGain =
      candidate.kind === 'roll' ? ROLL_GAIN : candidate.kind === 'settle' ? SETTLE_GAIN : 1;
    const voice = voicingFor(die.profile, surface, candidate);
    // A ordem das multiplicações é a mesma de antes dos sons de tema: um tema
    // sem `sounds` produz exatamente os mesmos ganhos.
    const common =
      intensityToGain(candidate.intensity) *
      crowdAttenuation(moving) *
      repeatAttenuation(sinceLast) *
      kindGain;
    const gainJitter = dbToGain(jitter(rng, GAIN_JITTER_DB));
    const gain = common * voice.gain * gainJitter;
    if (gain < MIN_EVENT_GAIN) continue;

    const variant = variantOf(rng, voice.group);
    const pitch = semitonesToRate(jitter(rng, PITCH_JITTER_SEMITONES));
    events.push({
      timeMs,
      kind: candidate.kind,
      group: voice.group,
      variant,
      gain,
      rate: voice.rate * pitch,
      dieId: die.dieId,
      ...(voice.custom
        ? {
            fallback: fallbackFor(
              baseVoiceFor(die.profile, surface, candidate),
              variant,
              common,
              gainJitter,
              pitch,
            ),
          }
        : {}),
    });
    lastSoundMs[candidate.dieIndex] = timeMs;
    if (candidate.otherIndex !== undefined) lastSoundMs[candidate.otherIndex] = timeMs;
  }

  return events;
}
