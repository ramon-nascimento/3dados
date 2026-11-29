import {
  EFFECTS,
  MATERIAL_PRESETS,
  MATERIALS,
  SOUND_PROFILES,
  TEXTURES,
  isDiceError,
  parseTheme,
  serializeTheme,
  type DiceEngine,
  type FaceImage,
  type FaceImageFit,
  type FaceImageMode,
  type MaterialKind,
  type TextureKind,
  type ThemeConfig,
  type ThemeFaceImages,
  type ThemeSounds,
} from '3dados';
import { PLAYGROUND_PRESETS, effectLabel } from './effects-panel';
import { EXAMPLE_THEMES, deleteStoredTheme, loadStoredThemes, saveStoredTheme } from './themes';

/**
 * Sons de exemplo: amostras do próprio pacote, servidas em /sounds/ pelo
 * playground, trocadas de papel para que a diferença se ouça.
 */
const EXAMPLE_SOUNDS: ThemeSounds = {
  impact: {
    light: ['/sounds/glass-light-1.wav', '/sounds/glass-light-2.wav'],
    heavy: ['/sounds/metal-heavy-1.wav', '/sounds/metal-heavy-2.wav'],
  },
  roll: ['/sounds/stone-light-1.wav'],
  settle: ['/sounds/thud.wav'],
  launch: '/sounds/bell.wav',
};

/** Campos de som do formulário, na ordem do tema. */
const SOUND_FIELDS = ['impact-light', 'impact-heavy', 'roll', 'settle', 'launch'] as const;
type SoundField = (typeof SOUND_FIELDS)[number];

function soundUrls(sounds: ThemeSounds | undefined, field: SoundField): string[] {
  if (!sounds) return [];
  switch (field) {
    case 'impact-light':
      return sounds.impact?.light ?? [];
    case 'impact-heavy':
      return sounds.impact?.heavy ?? [];
    case 'roll':
      return sounds.roll ?? [];
    case 'settle':
      return sounds.settle ?? [];
    case 'launch':
      return sounds.launch === undefined ? [] : [sounds.launch];
  }
}

/** Efeitos oferecidos para os temas: os internos e os presets do playground. */
const THEME_EFFECTS: readonly string[] = [...EFFECTS, ...PLAYGROUND_PRESETS.map((p) => p.name)];

const MATERIAL_LABELS: Record<MaterialKind, string> = {
  plastic: 'Plástico',
  wood: 'Madeira',
  stone: 'Pedra',
  metal: 'Metal',
  glass: 'Vidro',
  crystal: 'Cristal',
};

const TEXTURE_LABELS: Record<TextureKind, string> = {
  none: 'Lisa',
  speckle: 'Respingos',
  marble: 'Mármore',
  'wood-grain': 'Veios de madeira',
  stone: 'Pedra',
};

/** Fontes oferecidas. O valor vazio usa a fonte incluída no pacote. */
const FONTS: readonly { value: string; label: string }[] = [
  { value: '', label: 'Padrão (Atkinson Hyperlegible Next)' },
  { value: 'Georgia, "Times New Roman", serif', label: 'Serifada do sistema' },
  { value: 'ui-monospace, Consolas, monospace', label: 'Monoespaçada do sistema' },
  { value: 'system-ui, "Segoe UI", Roboto, sans-serif', label: 'Sem serifa do sistema' },
];

/** Campos numéricos: ausentes no tema usam o padrão do material. */
const NUMERIC_FIELDS = [
  { key: 'opacity', label: 'Opacidade', min: 0, max: 1, step: 0.01 },
  { key: 'roughness', label: 'Rugosidade', min: 0, max: 1, step: 0.01 },
  { key: 'metalness', label: 'Metalicidade', min: 0, max: 1, step: 0.01 },
  { key: 'bevel', label: 'Chanfro das arestas', min: 0, max: 0.12, step: 0.005 },
] as const;
type NumericKey = (typeof NUMERIC_FIELDS)[number]['key'];

/**
 * Dados físicos que aceitam imagens e as chaves de cada um. Nos dados padrão a
 * chave serve aos dois modos: é o texto do rótulo e o `id` da face.
 */
const IMAGE_DICE: readonly { type: string; label: string; keys: readonly string[] }[] = [
  { type: 'd4', label: 'd4', keys: range(1, 4) },
  { type: 'd6', label: 'd6', keys: range(1, 6) },
  { type: 'd8', label: 'd8', keys: range(1, 8) },
  { type: 'd10', label: 'd10', keys: range(0, 9) },
  { type: 'd12', label: 'd12', keys: range(1, 12) },
  { type: 'd20', label: 'd20', keys: range(1, 20) },
  {
    type: 'd100:tens',
    label: 'd100 (dezenas)',
    keys: range(0, 9).map((digit) => `${digit}0`),
  },
  { type: 'd100:units', label: 'd100 (unidades)', keys: range(0, 9) },
];

function range(from: number, to: number): string[] {
  return Array.from({ length: to - from + 1 }, (_, i) => String(from + i));
}

/**
 * Figura de exemplo, desenhada aqui e entregue como URL `blob:`: uma estrela
 * (para o lugar do número) ou um fundo em degradê, com a cor variando por face.
 */
async function exampleImage(index: number, count: number, mode: FaceImageMode): Promise<string> {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext('2d')!;
  const hue = Math.round((index / count) * 360);
  if (mode === 'background') {
    const gradient = context.createLinearGradient(0, 0, size, size);
    gradient.addColorStop(0, `hsl(${hue} 80% 70%)`);
    gradient.addColorStop(1, `hsl(${(hue + 60) % 360} 80% 35%)`);
    context.fillStyle = gradient;
    context.fillRect(0, 0, size, size);
    context.strokeStyle = 'rgb(255 255 255 / 0.35)';
    context.lineWidth = 10;
    for (let radius = 30; radius < size; radius += 40) {
      context.beginPath();
      context.arc(size / 2, size / 2, radius, 0, Math.PI * 2);
      context.stroke();
    }
  } else {
    const points = 4 + (index % 5);
    context.translate(size / 2, size / 2);
    context.beginPath();
    for (let i = 0; i < points * 2; i++) {
      const radius = i % 2 === 0 ? size * 0.47 : size * 0.21;
      const angle = (i * Math.PI) / points - Math.PI / 2;
      context.lineTo(Math.cos(angle) * radius, Math.sin(angle) * radius);
    }
    context.closePath();
    context.fillStyle = `hsl(${hue} 85% 45%)`;
    context.fill();
    context.lineWidth = 8;
    context.strokeStyle = `hsl(${hue} 85% 20%)`;
    context.stroke();
  }
  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob(resolve, 'image/png');
  });
  if (!blob) throw new Error('Não foi possível gerar a figura.');
  return URL.createObjectURL(blob);
}

interface CatalogEntry {
  theme: ThemeConfig;
  saved: boolean;
}

function byTestId<T extends HTMLElement = HTMLElement>(id: string): T {
  const element = document.querySelector<T>(`[data-testid="${id}"]`);
  if (!element) throw new Error(`Elemento não encontrado: ${id}`);
  return element;
}

function option(value: string, label: string): HTMLOptionElement {
  const element = document.createElement('option');
  element.value = value;
  element.textContent = label;
  return element;
}

function describeError(error: unknown): string {
  if (isDiceError(error)) return error.message;
  return error instanceof Error ? error.message : String(error);
}

export interface ThemePanel {
  /** Temas disponíveis para as rolagens (exemplos e salvos). */
  themes(): readonly ThemeConfig[];
}

/**
 * Painel de personalização. Edita um tema, registra no motor a cada mudança
 * (os dados na mesa são redesenhados na hora), salva no navegador e exporta
 * ou importa o JSON.
 */
export function createThemePanel(engine: DiceEngine, onCatalogChange: () => void): ThemePanel {
  const select = byTestId<HTMLSelectElement>('theme-select');
  const idInput = byTestId<HTMLInputElement>('theme-id');
  const nameInput = byTestId<HTMLInputElement>('theme-name');
  const material = byTestId<HTMLSelectElement>('theme-material');
  const primary = byTestId<HTMLInputElement>('theme-primary');
  const secondary = byTestId<HTMLInputElement>('theme-secondary');
  const numbers = byTestId<HTMLInputElement>('theme-numbers');
  const font = byTestId<HTMLSelectElement>('theme-font');
  const texture = byTestId<HTMLSelectElement>('theme-texture');
  const soundProfile = byTestId<HTMLSelectElement>('theme-sound-profile');
  const emissiveOn = byTestId<HTMLInputElement>('theme-emissive-on');
  const emissiveColor = byTestId<HTMLInputElement>('theme-emissive-color');
  const emissiveIntensity = byTestId<HTMLInputElement>('theme-emissive-intensity');
  const emissiveTarget = byTestId<HTMLSelectElement>('theme-emissive-target');
  const json = byTestId<HTMLTextAreaElement>('theme-json');
  const importInput = byTestId<HTMLInputElement>('theme-import');
  const status = byTestId('theme-status');
  const imageFields = byTestId('theme-images');
  const imageDie = byTestId<HTMLSelectElement>('theme-image-die');
  const imageKey = byTestId<HTMLSelectElement>('theme-image-key');
  const imageMode = byTestId<HTMLSelectElement>('theme-image-mode');
  const imageFit = byTestId<HTMLSelectElement>('theme-image-fit');
  const imageUrl = byTestId<HTMLInputElement>('theme-image-url');
  const imageList = byTestId<HTMLUListElement>('theme-image-list');
  const soundFields = byTestId('theme-sounds');
  const soundInputs = new Map(
    SOUND_FIELDS.map((field) => [field, byTestId<HTMLInputElement>(`theme-sound-${field}`)]),
  );
  const soundGain = byTestId<HTMLInputElement>('theme-sound-gain');
  const numericRows = byTestId('theme-numeric');
  const effectChecks = byTestId('theme-effects');

  material.append(...MATERIALS.map((m) => option(m, MATERIAL_LABELS[m])));
  // Os perfis sonoros têm os mesmos nomes dos materiais.
  soundProfile.append(
    option('', 'Do material'),
    ...SOUND_PROFILES.map((profile) => option(profile, MATERIAL_LABELS[profile])),
  );
  font.append(...FONTS.map(({ value, label }) => option(value, label)));
  texture.append(
    option('', 'Padrão do material'),
    ...TEXTURES.map((t) => option(t, TEXTURE_LABELS[t])),
  );

  const numeric = new Map<
    NumericKey,
    { custom: HTMLInputElement; range: HTMLInputElement; output: HTMLOutputElement }
  >();
  for (const field of NUMERIC_FIELDS) {
    const row = document.createElement('div');
    row.className = 'numeric-row';
    const custom = document.createElement('input');
    custom.type = 'checkbox';
    custom.dataset.testid = `theme-${field.key}-custom`;
    custom.setAttribute('aria-label', `Personalizar ${field.label.toLowerCase()}`);
    const label = document.createElement('label');
    label.className = 'inline';
    label.append(custom, document.createTextNode(field.label));
    const range = document.createElement('input');
    range.type = 'range';
    range.min = String(field.min);
    range.max = String(field.max);
    range.step = String(field.step);
    range.dataset.testid = `theme-${field.key}`;
    range.setAttribute('aria-label', field.label);
    const output = document.createElement('output');
    row.append(label, range, output);
    numericRows.append(row);
    numeric.set(field.key, { custom, range, output });
  }

  const effectInputs = new Map<string, HTMLInputElement>();
  for (const name of THEME_EFFECTS) {
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.dataset.testid = `theme-effect-${name}`;
    const label = document.createElement('label');
    label.className = 'inline';
    label.append(input, document.createTextNode(effectLabel(name)));
    effectChecks.append(label);
    effectInputs.set(name, input);
  }

  /** Imagens do tema em edição. */
  let faceImages: ThemeFaceImages = {};
  /** Sons do tema em edição. */
  let sounds: ThemeSounds | undefined;

  function fillSoundFields(): void {
    for (const [field, input] of soundInputs) input.value = soundUrls(sounds, field).join(' ');
    soundGain.value = sounds?.gain === undefined ? '' : String(sounds.gain);
  }

  /** Lê os campos de som. Não valida: `parseTheme` aponta o campo com problema. */
  function readSoundFields(): ThemeSounds | undefined {
    const list = (field: SoundField) =>
      soundInputs.get(field)!.value.trim().split(/\s+/).filter(Boolean);
    const read: ThemeSounds = {};
    const light = list('impact-light');
    const heavy = list('impact-heavy');
    if (light.length > 0 || heavy.length > 0) {
      read.impact = {
        ...(light.length > 0 ? { light } : {}),
        ...(heavy.length > 0 ? { heavy } : {}),
      };
    }
    const roll = list('roll');
    if (roll.length > 0) read.roll = roll;
    const settle = list('settle');
    if (settle.length > 0) read.settle = settle;
    const launch = soundInputs.get('launch')!.value.trim();
    if (launch) read.launch = launch;
    if (soundGain.value.trim() !== '') read.gain = Number(soundGain.value);
    return Object.keys(read).length > 0 ? read : undefined;
  }

  imageDie.append(...IMAGE_DICE.map(({ type, label }) => option(type, label)));
  imageDie.value = 'd6';
  function fillImageKeys(): void {
    const keys = IMAGE_DICE.find(({ type }) => type === imageDie.value)?.keys ?? [];
    imageKey.replaceChildren(...keys.map((key) => option(key, key)));
  }
  fillImageKeys();

  function renderImageList(): void {
    const rows: HTMLLIElement[] = [];
    for (const [type, faces] of Object.entries(faceImages)) {
      for (const [key, image] of Object.entries(faces)) {
        const row = document.createElement('li');
        const preview = document.createElement('img');
        preview.src = image.url;
        preview.alt = '';
        const text = document.createElement('span');
        const mode = (image.mode ?? 'replace') === 'replace' ? 'no lugar do número' : 'fundo';
        text.textContent = `${type} · ${key} · ${mode}`;
        text.title = image.url;
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.textContent = 'Remover';
        remove.dataset.testid = `theme-image-remove-${type}-${key}`;
        remove.addEventListener('click', () => {
          const rest = { ...faceImages[type] };
          delete rest[key];
          faceImages = { ...faceImages, [type]: rest };
          if (Object.keys(rest).length === 0) delete faceImages[type];
          renderImageList();
          apply(readForm());
        });
        row.append(preview, text, remove);
        rows.push(row);
      }
    }
    imageList.replaceChildren(...rows);
  }

  function imageOptions(url: string): FaceImage {
    return {
      url,
      mode: imageMode.value as FaceImageMode,
      ...(imageFit.value ? { fit: imageFit.value as FaceImageFit } : {}),
    };
  }

  const catalog = new Map<string, CatalogEntry>();
  /** Efeitos do tema que o playground não conhece: preservados ao salvar. */
  let unknownEffects: string[] = [];

  function setStatus(text: string, state?: 'ok' | 'bad'): void {
    status.textContent = text;
    if (state) status.dataset.state = state;
    else delete status.dataset.state;
  }

  function rebuildCatalog(selectedId?: string): void {
    catalog.clear();
    for (const theme of EXAMPLE_THEMES) catalog.set(theme.id, { theme, saved: false });
    const stored = loadStoredThemes();
    for (const theme of stored.themes) catalog.set(theme.id, { theme, saved: true });
    if (stored.rejected.length > 0) {
      setStatus(`Temas salvos ignorados: ${stored.rejected.join(' · ')}`, 'bad');
    }
    for (const { theme } of catalog.values()) engine.registerTheme(theme);

    select.replaceChildren(
      ...[...catalog.values()].map(({ theme, saved }) =>
        option(theme.id, `${theme.name}${saved ? ' (salvo)' : ''}`),
      ),
    );
    if (selectedId && catalog.has(selectedId)) select.value = selectedId;
    onCatalogChange();
  }

  /** Mostra no formulário os padrões do material para os campos não personalizados. */
  function syncNumeric(theme: Partial<ThemeConfig>): void {
    const defaults = MATERIAL_PRESETS[material.value as MaterialKind].appearance;
    for (const field of NUMERIC_FIELDS) {
      const row = numeric.get(field.key)!;
      const value = theme[field.key];
      row.custom.checked = value !== undefined;
      row.range.disabled = value === undefined;
      row.range.value = String(value ?? defaults[field.key]);
      row.output.value = Number(row.range.value).toFixed(field.key === 'bevel' ? 3 : 2);
    }
  }

  function fillForm(theme: ThemeConfig): void {
    idInput.value = theme.id;
    nameInput.value = theme.name;
    material.value = theme.material;
    primary.value = theme.colors.primary;
    secondary.value = theme.colors.secondary;
    numbers.value = theme.colors.numbers;
    font.value = FONTS.some(({ value }) => value === (theme.font ?? '')) ? (theme.font ?? '') : '';
    texture.value = theme.texture ?? '';
    emissiveOn.checked = theme.emissive !== undefined;
    emissiveColor.value = theme.emissive?.color ?? '#ffffff';
    emissiveIntensity.value = String(theme.emissive?.intensity ?? 1);
    emissiveTarget.value = theme.emissive?.target ?? 'numbers';
    // Um perfil que o motor não conhece é preservado e aparece marcado.
    const profile = theme.soundProfile ?? '';
    if (![...soundProfile.options].some((element) => element.value === profile)) {
      soundProfile.append(option(profile, `${profile} (desconhecido)`));
    }
    soundProfile.value = profile;
    const effects = theme.effects ?? [];
    for (const [name, input] of effectInputs) input.checked = effects.includes(name);
    unknownEffects = effects.filter((name) => !effectInputs.has(name));
    syncNumeric(theme);
    faceImages = structuredClone(theme.faceImages ?? {});
    renderImageList();
    sounds = theme.sounds === undefined ? undefined : structuredClone(theme.sounds);
    fillSoundFields();
    json.value = serializeTheme(theme);
  }

  /** Lê o formulário. O tema ainda não foi validado. */
  function readForm(): ThemeConfig {
    const theme: ThemeConfig = {
      schemaVersion: 3,
      id: idInput.value.trim(),
      name: nameInput.value,
      material: material.value as MaterialKind,
      colors: { primary: primary.value, secondary: secondary.value, numbers: numbers.value },
    };
    if (font.value) theme.font = font.value;
    if (texture.value) theme.texture = texture.value as TextureKind;
    if (soundProfile.value) theme.soundProfile = soundProfile.value;
    for (const field of NUMERIC_FIELDS) {
      const row = numeric.get(field.key)!;
      if (row.custom.checked) theme[field.key] = Number(row.range.value);
    }
    if (emissiveOn.checked) {
      theme.emissive = {
        color: emissiveColor.value,
        intensity: Number(emissiveIntensity.value),
        target: emissiveTarget.value as 'numbers' | 'body',
      };
    }
    const effects = [
      ...[...effectInputs].filter(([, input]) => input.checked).map(([name]) => name),
      ...unknownEffects,
    ];
    if (effects.length > 0) theme.effects = effects;
    if (Object.keys(faceImages).length > 0) theme.faceImages = structuredClone(faceImages);
    if (sounds) theme.sounds = structuredClone(sounds);
    return theme;
  }

  /** Valida e registra no motor; os dados na mesa mudam de aparência na hora. */
  function apply(theme: unknown): ThemeConfig | undefined {
    try {
      const parsed = parseTheme(theme);
      engine.registerTheme(parsed);
      json.value = serializeTheme(parsed);
      setStatus(`"${parsed.name}" aplicado.`, 'ok');
      return parsed;
    } catch (error) {
      setStatus(describeError(error), 'bad');
      return undefined;
    }
  }

  function onFormInput(event: Event): void {
    // O JSON e o arquivo têm botões próprios; o seletor de tema, o evento `change`.
    if (event.target === json || event.target === importInput || event.target === select) return;
    // As imagens só entram no tema pelos botões do grupo.
    if (event.target instanceof Node && imageFields.contains(event.target)) return;
    // Os sons também.
    if (event.target instanceof Node && soundFields.contains(event.target)) return;
    if (event.target === material) {
      // Trocar o material mostra os padrões dele nos campos não personalizados.
      syncNumeric(readForm());
    }
    for (const field of NUMERIC_FIELDS) {
      const row = numeric.get(field.key)!;
      row.range.disabled = !row.custom.checked;
      row.output.value = Number(row.range.value).toFixed(field.key === 'bevel' ? 3 : 2);
    }
    apply(readForm());
  }

  byTestId('theme-form').addEventListener('input', onFormInput);
  byTestId('theme-form').addEventListener('submit', (event) => event.preventDefault());

  select.addEventListener('change', () => {
    const entry = catalog.get(select.value);
    if (!entry) return;
    fillForm(entry.theme);
    setStatus(`Editando "${entry.theme.name}".`);
  });

  imageDie.addEventListener('change', fillImageKeys);

  byTestId('theme-image-add').addEventListener('click', () => {
    const url = imageUrl.value.trim();
    if (!url) {
      setStatus('Informe a URL da imagem.', 'bad');
      return;
    }
    const previous = faceImages;
    faceImages = {
      ...faceImages,
      [imageDie.value]: { ...faceImages[imageDie.value], [imageKey.value]: imageOptions(url) },
    };
    // Uma URL recusada pela validação não fica no tema em edição.
    if (!apply(readForm())) faceImages = previous;
    renderImageList();
  });

  byTestId('theme-image-examples').addEventListener('click', () => {
    const type = imageDie.value;
    const keys = IMAGE_DICE.find((die) => die.type === type)?.keys ?? [];
    // Lidos agora: o formulário pode mudar enquanto as figuras são geradas.
    const options = imageOptions('');
    const mode = options.mode ?? 'replace';
    void Promise.all(keys.map((_, i) => exampleImage(i, keys.length, mode)))
      .then((urls) => {
        faceImages = {
          ...faceImages,
          [type]: Object.fromEntries(keys.map((key, i) => [key, { ...options, url: urls[i]! }])),
        };
        renderImageList();
        apply(readForm());
      })
      .catch((error: unknown) => {
        setStatus(describeError(error), 'bad');
      });
  });

  byTestId('theme-image-check').addEventListener('click', () => {
    const theme = apply(readForm());
    if (!theme) return;
    setStatus('Carregando as imagens…');
    engine.preloadTheme(theme.id).then(
      () => {
        setStatus(`Imagens de "${theme.name}" carregadas.`, 'ok');
      },
      (error: unknown) => {
        setStatus(describeError(error), 'bad');
      },
    );
  });

  byTestId('theme-sounds-apply').addEventListener('click', () => {
    const previous = sounds;
    sounds = readSoundFields();
    // Sons recusados pela validação não ficam no tema em edição.
    if (!apply(readForm())) sounds = previous;
  });

  byTestId('theme-sounds-examples').addEventListener('click', () => {
    sounds = structuredClone(EXAMPLE_SOUNDS);
    fillSoundFields();
    apply(readForm());
  });

  // Toca cada URL dos campos, em sequência, como som especial: é um gesto,
  // então também libera o áudio.
  byTestId('theme-sounds-listen').addEventListener('click', () => {
    const urls = SOUND_FIELDS.flatMap((field) => soundUrls(readSoundFields(), field));
    if (urls.length === 0) {
      setStatus('Informe ao menos uma URL de som.', 'bad');
      return;
    }
    void engine.audio.unlock().then(async (running) => {
      if (!running) {
        setStatus('O áudio está desligado ou indisponível (painel de áudio).', 'bad');
        return;
      }
      try {
        await Promise.all(urls.map((url, i) => engine.audio.registerSound(`tema-${i}`, url)));
        urls.forEach((_, i) => engine.audio.play(`tema-${i}`, { delayMs: i * 450 }));
        setStatus(`Tocando ${urls.length} som(ns) do tema.`, 'ok');
      } catch (error) {
        setStatus(describeError(error), 'bad');
      }
    });
  });

  byTestId('theme-sounds-check').addEventListener('click', () => {
    const theme = apply(readForm());
    if (!theme) return;
    setStatus('Carregando os sons e as imagens…');
    engine.preloadTheme(theme.id).then(
      () => {
        setStatus(`Sons e imagens de "${theme.name}" carregados.`, 'ok');
      },
      (error: unknown) => {
        setStatus(describeError(error), 'bad');
      },
    );
  });

  byTestId('theme-save').addEventListener('click', () => {
    const theme = apply(readForm());
    if (!theme) return;
    try {
      saveStoredTheme(theme);
    } catch (error) {
      setStatus(`Não foi possível salvar: ${describeError(error)}`, 'bad');
      return;
    }
    rebuildCatalog(theme.id);
    setStatus(`"${theme.name}" salvo neste navegador.`, 'ok');
  });

  byTestId('theme-delete').addEventListener('click', () => {
    const id = select.value;
    if (!catalog.get(id)?.saved) {
      setStatus('Só temas salvos podem ser excluídos; os exemplos são fixos.', 'bad');
      return;
    }
    deleteStoredTheme(id);
    rebuildCatalog();
    const entry = catalog.get(select.value);
    if (entry) fillForm(entry.theme);
    setStatus(`Tema "${id}" excluído deste navegador.`, 'ok');
  });

  byTestId('theme-load-json').addEventListener('click', () => {
    const theme = apply(json.value);
    if (theme) fillForm(theme);
  });

  byTestId('theme-export').addEventListener('click', () => {
    const theme = apply(readForm());
    if (!theme) return;
    const blob = new Blob([serializeTheme(theme)], { type: 'application/json' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `${theme.id}.json`;
    link.click();
    URL.revokeObjectURL(link.href);
  });

  importInput.addEventListener('change', () => {
    const file = importInput.files?.[0];
    if (!file) return;
    void file.text().then((text) => {
      const theme = apply(text);
      if (theme) fillForm(theme);
      importInput.value = '';
    });
  });

  rebuildCatalog('default');
  fillForm(catalog.get('default')!.theme);
  if (!status.textContent) setStatus('Edite os campos: os dados na mesa mudam na hora.');

  return {
    themes: () => [...catalog.values()].map(({ theme }) => theme),
  };
}
