/** Perfis sonoros dos dados: um por material. */
export const SOUND_PROFILES = ['plastic', 'wood', 'stone', 'metal', 'glass', 'crystal'] as const;
export type SoundProfile = (typeof SOUND_PROFILES)[number];

/** Superfície em que os dados caem. */
export const SURFACES = ['wood', 'felt'] as const;
export type Surface = (typeof SURFACES)[number];

/** Sons especiais embutidos, tocados quando a aplicação pede (`engine.audio.play`). */
export const BUILTIN_SOUNDS = ['bell', 'thud'] as const;
export type BuiltinSound = (typeof BUILTIN_SOUNDS)[number];

export function isSoundProfile(value: unknown): value is SoundProfile {
  return typeof value === 'string' && (SOUND_PROFILES as readonly string[]).includes(value);
}

export function isSurface(value: unknown): value is Surface {
  return typeof value === 'string' && (SURFACES as readonly string[]).includes(value);
}

/**
 * Grupo de amostras embutido: o nome é o prefixo dos arquivos em
 * `assets/sounds/` (`plastic-light-1.wav`, ...).
 */
export type BuiltinSampleGroup =
  `${Exclude<SoundProfile, 'crystal'>}-${'light' | 'heavy'}` | 'felt' | 'launch' | BuiltinSound;

/**
 * Grupo de amostras: variações do mesmo som, sorteadas a cada uso. Ou é um
 * grupo embutido, ou um grupo de um tema (ver {@link themeSampleGroup}).
 */
// `string & {}` mantém a sugestão dos nomes embutidos no editor.
export type SampleGroup = BuiltinSampleGroup | (string & {});

/** Quantos arquivos cada grupo embutido tem. Tem de casar com scripts/convert-sounds.js. */
export const BUILTIN_SAMPLE_GROUP_SIZES: Readonly<Record<BuiltinSampleGroup, number>> = {
  'plastic-light': 3,
  'plastic-heavy': 3,
  'wood-light': 3,
  'wood-heavy': 3,
  'stone-light': 3,
  'stone-heavy': 3,
  'metal-light': 3,
  'metal-heavy': 3,
  'glass-light': 3,
  'glass-heavy': 3,
  felt: 3,
  launch: 2,
  bell: 1,
  thud: 1,
};

export const BUILTIN_SAMPLE_GROUPS = Object.keys(
  BUILTIN_SAMPLE_GROUP_SIZES,
) as BuiltinSampleGroup[];

export function isBuiltinSampleGroup(group: string): group is BuiltinSampleGroup {
  return Object.hasOwn(BUILTIN_SAMPLE_GROUP_SIZES, group);
}

/** Nome do arquivo de uma variação de um grupo embutido. */
export function sampleFileName(group: BuiltinSampleGroup, variant: number): string {
  return BUILTIN_SAMPLE_GROUP_SIZES[group] === 1 ? `${group}.wav` : `${group}-${variant + 1}.wav`;
}

/** Prefixo do nome dos grupos de sons de tema. */
const THEME_GROUP_PREFIX = 'theme:';

/**
 * Nome do grupo formado pelas URLs de um tema, uma por variação. O nome leva
 * as próprias URLs (separadas por espaço, que uma URL válida não contém):
 * temas com as mesmas URLs dividem o grupo, e o grupo não depende de nenhum
 * estado guardado. As URLs já devem ter sido validadas pelo tema.
 */
export function themeSampleGroup(urls: readonly string[]): SampleGroup {
  return THEME_GROUP_PREFIX + urls.join(' ');
}

/** URLs de um grupo de tema, na ordem das variações; `undefined` para outro grupo. */
export function themeGroupUrls(group: SampleGroup): string[] | undefined {
  if (!group.startsWith(THEME_GROUP_PREFIX)) return undefined;
  const urls = group.slice(THEME_GROUP_PREFIX.length).split(' ');
  return urls.every((url) => url.length > 0) ? urls : undefined;
}

/**
 * Registro dos grupos: quantas variações um grupo tem. Os embutidos vêm da
 * tabela dos arquivos do pacote; os de tema, das URLs que o nome carrega.
 * Devolve 0 para um grupo desconhecido.
 */
export function sampleGroupSize(group: SampleGroup): number {
  if (isBuiltinSampleGroup(group)) return BUILTIN_SAMPLE_GROUP_SIZES[group];
  return themeGroupUrls(group)?.length ?? 0;
}

/** Como um perfil soa: de que amostras parte e como elas são alteradas. */
export interface ProfileVoicing {
  /** Prefixo das amostras (o cristal reaproveita as de vidro, mais agudas). */
  samples: Exclude<SoundProfile, 'crystal'>;
  /** Fator de velocidade de reprodução (altura). */
  rate: number;
  /** Ajuste de ganho do perfil, para equilibrar materiais entre si. */
  gain: number;
  /**
   * Altura do baque no feltro: materiais densos soam mais graves. Multiplica a
   * velocidade das amostras de feltro.
   */
  feltRate: number;
}

export const PROFILE_VOICING: Readonly<Record<SoundProfile, Readonly<ProfileVoicing>>> = {
  plastic: { samples: 'plastic', rate: 1, gain: 1, feltRate: 1.05 },
  wood: { samples: 'wood', rate: 1, gain: 0.9, feltRate: 1.1 },
  stone: { samples: 'stone', rate: 1.15, gain: 0.8, feltRate: 0.9 },
  metal: { samples: 'metal', rate: 1, gain: 0.7, feltRate: 0.85 },
  glass: { samples: 'glass', rate: 1, gain: 0.75, feltRate: 0.95 },
  crystal: { samples: 'glass', rate: 1.3, gain: 0.7, feltRate: 0.95 },
};

/** Como tocar um tipo de contato: de que grupo e com que altura e ganho. */
export interface SoundVoice {
  group: SampleGroup;
  /** Fator de velocidade de reprodução (altura). */
  rate: number;
  /** Ajuste de ganho. */
  gain: number;
  /**
   * Veio do tema. Um som do tema toca em qualquer superfície, inclusive no
   * feltro; um do perfil vira o baque abafado no feltro.
   */
  custom: boolean;
}

/**
 * Perfil sonoro resolvido de um dado: o perfil base (do tema ou do material)
 * com os grupos que o tema substituiu. É o que o planejador consome.
 */
export interface ResolvedSoundProfile {
  /** Perfil base: dá os grupos que o tema não definiu. */
  base: SoundProfile;
  impactLight: SoundVoice;
  impactHeavy: SoundVoice;
  roll: SoundVoice;
  settle: SoundVoice;
  /** Baque no feltro, para os contatos com a mesa que não têm som do tema. */
  felt: SoundVoice;
  /** Som de lançamento próprio do tema. Sem ele, o dado entra no chacoalhar padrão. */
  launch?: SoundVoice;
}

/**
 * Os sons de um tema, na forma de `ThemeConfig.sounds` (que fica em
 * `customization`, módulo que o áudio não importa).
 */
export interface ThemeSoundsInput {
  impact?: { light?: readonly string[]; heavy?: readonly string[] };
  roll?: readonly string[];
  settle?: readonly string[];
  launch?: string;
  gain?: number;
}

/**
 * Resolve o perfil de um dado: cada grupo que o tema define substitui o do
 * perfil base; o que faltar vem do perfil base. Os sons do tema tocam na
 * altura original e com o ganho do tema (`gain`, padrão 1); os do perfil base
 * mantêm a altura e o ganho do perfil.
 */
export function resolveSoundProfile(
  base: SoundProfile,
  sounds?: ThemeSoundsInput,
): ResolvedSoundProfile {
  const voicing = PROFILE_VOICING[base];
  const light: SoundVoice = {
    group: `${voicing.samples}-light`,
    rate: voicing.rate,
    gain: voicing.gain,
    custom: false,
  };
  const heavy: SoundVoice = { ...light, group: `${voicing.samples}-heavy` };
  const themeGain = sounds?.gain ?? 1;
  const custom = (urls: readonly string[] | undefined, fallback: SoundVoice): SoundVoice =>
    urls === undefined || urls.length === 0
      ? fallback
      : { group: themeSampleGroup(urls), rate: 1, gain: themeGain, custom: true };
  const profile: ResolvedSoundProfile = {
    base,
    impactLight: custom(sounds?.impact?.light, light),
    impactHeavy: custom(sounds?.impact?.heavy, heavy),
    roll: custom(sounds?.roll, light),
    settle: custom(sounds?.settle, light),
    felt: { group: 'felt', rate: voicing.feltRate, gain: voicing.gain, custom: false },
  };
  if (sounds?.launch !== undefined) {
    profile.launch = custom([sounds.launch], light);
  }
  return profile;
}
