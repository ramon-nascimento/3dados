import { describe, expect, it } from 'vitest';
import { DiceError } from '../../src/core/errors';
import {
  DEFAULT_THEME,
  MATERIAL_PRESETS,
  MATERIALS,
  THEME_SCHEMA_VERSION,
  materialPhysics,
  migrateTheme,
  parseTheme,
  resolveAppearance,
  serializeTheme,
  themeSoundUrls,
  type ThemeConfig,
  type ThemeMigration,
} from '../../src/customization';

/** Tema com todos os campos preenchidos. */
function fullTheme(material: ThemeConfig['material']): ThemeConfig {
  return {
    schemaVersion: 3,
    id: `full-${material}`,
    name: `Completo (${material})`,
    material,
    colors: { primary: '#123456', secondary: '#abcdef', numbers: '#ffffff' },
    font: '"Atkinson Hyperlegible Next", Georgia, serif',
    texture: 'marble',
    opacity: 0.8,
    roughness: 0.25,
    metalness: 0.4,
    emissive: { color: '#ff8800', intensity: 1.5, target: 'body' },
    bevel: 0.04,
    effects: ['glow', 'trail'],
    soundProfile: 'custom-profile',
    faceImages: {
      d6: {
        '1': { url: 'https://cdn.exemplo.test/caveira.png' },
        '6': { url: '/imagens/estrela.webp', mode: 'background', fit: 'contain' },
      },
      'd100:tens': { '00': { url: './zero.svg', mode: 'replace', fit: 'cover' } },
    },
    sounds: {
      impact: { light: ['/sons/leve-1.mp3', '/sons/leve-2.mp3'], heavy: ['/sons/forte.wav'] },
      roll: ['https://cdn.exemplo.test/tombo.mp3'],
      settle: ['./parou.mp3'],
      launch: 'blob:https://exemplo.test/0f8b0a5e-1c7d-4d0a-9a53-1f3a4b5c6d7e',
      gain: 1.5,
    },
  };
}

function expectInvalid(input: unknown, message: string | RegExp): void {
  let caught: unknown;
  try {
    parseTheme(input);
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(DiceError);
  expect((caught as DiceError).code).toBe('INVALID_THEME');
  expect((caught as DiceError).message).toMatch(message);
}

describe('serialização de temas', () => {
  it.each(MATERIALS)('ida e volta sem perda, com todos os campos (%s)', (material) => {
    const theme = fullTheme(material);
    const json = serializeTheme(theme);
    expect(parseTheme(json)).toEqual(theme);
    // O JSON é canônico: serializar de novo dá exatamente o mesmo texto.
    expect(serializeTheme(parseTheme(json))).toBe(json);
  });

  it.each(MATERIALS)('ida e volta sem perda, só com os campos obrigatórios (%s)', (material) => {
    const theme: ThemeConfig = {
      schemaVersion: 3,
      id: `min-${material}`,
      name: 'Mínimo',
      material,
      colors: { primary: '#000000', secondary: '#111111', numbers: '#eeeeee' },
    };
    const back = parseTheme(serializeTheme(theme));
    expect(back).toEqual(theme);
    // Campos opcionais ausentes não reaparecem preenchidos com padrões.
    expect(Object.keys(back)).toEqual(['schemaVersion', 'id', 'name', 'material', 'colors']);
  });

  it('o tema padrão é válido e sobrevive à ida e volta', () => {
    expect(parseTheme(serializeTheme(DEFAULT_THEME))).toEqual(DEFAULT_THEME);
  });

  it('aceita o texto JSON e o objeto, e devolve uma cópia', () => {
    const theme = fullTheme('wood');
    const parsed = parseTheme(theme);
    expect(parsed).toEqual(theme);
    expect(parsed).not.toBe(theme);
    expect(parsed.colors).not.toBe(theme.colors);
    expect(parsed.effects).not.toBe(theme.effects);
  });

  it('normaliza as cores para minúsculas e a ordem dos campos', () => {
    const shuffled = {
      colors: { numbers: '#FFFFFF', primary: '#A0B0C0', secondary: '#0A0B0C' },
      material: 'stone',
      name: 'Embaralhado',
      id: 'shuffled',
      schemaVersion: 1,
    };
    const json = serializeTheme(shuffled as ThemeConfig);
    expect(json.indexOf('"schemaVersion"')).toBeLessThan(json.indexOf('"id"'));
    expect(parseTheme(json).colors).toEqual({
      primary: '#a0b0c0',
      secondary: '#0a0b0c',
      numbers: '#ffffff',
    });
  });

  it('serializeTheme recusa um tema inválido', () => {
    expect(() => serializeTheme({ ...fullTheme('glass'), opacity: 2 })).toThrow(
      /opacity: esperado um número entre 0 e 1/,
    );
  });
});

describe('rejeição de temas inválidos', () => {
  const base = fullTheme('plastic');
  const without = (key: keyof ThemeConfig) => {
    const copy: Record<string, unknown> = { ...base };
    delete copy[key];
    return copy;
  };

  it.each<[string, unknown, RegExp]>([
    ['texto que não é JSON', '{ id: ', /não é JSON válido/],
    ['null', null, /esperado um objeto/],
    ['lista', [], /esperado um objeto/],
    ['sem versão', without('schemaVersion'), /schemaVersion: campo obrigatório/],
    ['versão zero', { ...base, schemaVersion: 0 }, /schemaVersion: esperado um inteiro/],
    ['versão fracionária', { ...base, schemaVersion: 1.5 }, /schemaVersion: esperado um inteiro/],
    ['versão em texto', { ...base, schemaVersion: '1' }, /schemaVersion: esperado um inteiro/],
    ['versão futura', { ...base, schemaVersion: 99 }, /versão 99 é mais nova que a suportada/],
    ['campo desconhecido', { ...base, colour: '#ffffff' }, /colour: campo desconhecido/],
    ['sem id', without('id'), /^Tema inválido: id: esperado um texto não vazio/],
    ['id com espaço', { ...base, id: 'meu tema' }, /id: contém caracteres não permitidos/],
    ['id longo', { ...base, id: 'a'.repeat(65) }, /id: no máximo 64 caracteres/],
    ['nome vazio', { ...base, name: '  ' }, /name: esperado um texto não vazio/],
    ['material desconhecido', { ...base, material: 'gold' }, /material: esperado um destes/],
    ['sem cores', without('colors'), /colors: esperado um objeto/],
    [
      'cor curta',
      { ...base, colors: { ...base.colors, primary: '#fff' } },
      /colors\.primary: esperada uma cor no formato "#rrggbb"/,
    ],
    [
      'cor por nome',
      { ...base, colors: { ...base.colors, numbers: 'white' } },
      /colors\.numbers: esperada uma cor/,
    ],
    [
      'cor faltando',
      { ...base, colors: { primary: '#000000', numbers: '#ffffff' } },
      /colors\.secondary: esperada uma cor/,
    ],
    [
      'campo desconhecido em cores',
      { ...base, colors: { ...base.colors, accent: '#000000' } },
      /colors\.accent: campo desconhecido/,
    ],
    ['fonte com declaração CSS', { ...base, font: 'Arial; color: red' }, /font: contém/],
    ['textura desconhecida', { ...base, texture: 'plaid' }, /texture: esperado um destes/],
    ['opacidade acima de 1', { ...base, opacity: 1.2 }, /opacity: esperado um número entre 0 e 1/],
    ['rugosidade negativa', { ...base, roughness: -0.1 }, /roughness: esperado um número entre/],
    ['metalicidade NaN', { ...base, metalness: Number.NaN }, /metalness: esperado um número\./],
    ['metalicidade em texto', { ...base, metalness: '1' }, /metalness: esperado um número\./],
    ['emissão sem cor', { ...base, emissive: { intensity: 1 } }, /emissive\.color: esperada/],
    [
      'emissão intensa demais',
      { ...base, emissive: { color: '#ffffff', intensity: 5 } },
      /emissive\.intensity: esperado um número entre 0 e 4/,
    ],
    [
      'alvo da emissão desconhecido',
      { ...base, emissive: { color: '#ffffff', intensity: 1, target: 'edges' } },
      /emissive\.target: esperado um destes valores: numbers, body/,
    ],
    ['chanfro grande demais', { ...base, bevel: 0.5 }, /bevel: esperado um número entre 0 e 0.12/],
    ['efeitos que não são lista', { ...base, effects: 'glow' }, /effects: esperada uma lista/],
    ['efeito vazio', { ...base, effects: ['glow', ''] }, /effects\[1\]: esperado um texto/],
    ['efeitos demais', { ...base, effects: Array(17).fill('x') }, /effects: no máximo 16 itens/],
    ['perfil sonoro vazio', { ...base, soundProfile: '' }, /soundProfile: esperado um texto/],
    ['imagens que não são objeto', { ...base, faceImages: [] }, /faceImages: esperado um objeto/],
    [
      'imagens de um dado que não são objeto',
      { ...base, faceImages: { d6: 'x.png' } },
      /faceImages\.d6: esperado um objeto/,
    ],
    [
      'imagem que é só a URL',
      { ...base, faceImages: { d6: { '1': 'x.png' } } },
      /faceImages\.d6\.1: esperado um objeto/,
    ],
    [
      'imagem sem URL',
      { ...base, faceImages: { d6: { '1': { mode: 'replace' } } } },
      /faceImages\.d6\.1\.url: esperada uma URL/,
    ],
    [
      'imagem em data:',
      { ...base, faceImages: { d6: { '1': { url: 'data:image/png;base64,AAAA' } } } },
      /faceImages\.d6\.1\.url: esperada uma URL http\(s\), blob: ou relativa/,
    ],
    [
      'imagem em javascript:',
      { ...base, faceImages: { d6: { '1': { url: 'JavaScript:alert(1)' } } } },
      /faceImages\.d6\.1\.url: esperada uma URL http/,
    ],
    [
      'URL com espaço',
      { ...base, faceImages: { d6: { '1': { url: '/minha imagem.png' } } } },
      /faceImages\.d6\.1\.url: a URL não pode ter espaços/,
    ],
    [
      'URL longa demais',
      { ...base, faceImages: { d6: { '1': { url: `/${'a'.repeat(2048)}` } } } },
      /faceImages\.d6\.1\.url: no máximo 2048 caracteres/,
    ],
    [
      'modo desconhecido',
      { ...base, faceImages: { d6: { '1': { url: '/a.png', mode: 'overlay' } } } },
      /faceImages\.d6\.1\.mode: esperado um destes valores: replace, background/,
    ],
    [
      'encaixe desconhecido',
      { ...base, faceImages: { d6: { '1': { url: '/a.png', fit: 'stretch' } } } },
      /faceImages\.d6\.1\.fit: esperado um destes valores: contain, cover/,
    ],
    [
      'campo desconhecido na imagem',
      { ...base, faceImages: { d6: { '1': { url: '/a.png', alt: 'x' } } } },
      /faceImages\.d6\.1\.alt: campo desconhecido/,
    ],
    [
      'chave de face longa demais',
      { ...base, faceImages: { d6: { ['x'.repeat(33)]: { url: '/a.png' } } } },
      /chave de face inválida/,
    ],
    [
      'imagens demais em um dado',
      {
        ...base,
        faceImages: {
          d6: Object.fromEntries(
            Array.from({ length: 129 }, (_, i) => [`f${i}`, { url: '/a.png' }]),
          ),
        },
      },
      /faceImages\.d6: no máximo 128 imagens/,
    ],
  ])('%s', (_, input, message) => {
    expectInvalid(input, message);
  });

  it('o erro traz o caminho do campo em `details`', () => {
    try {
      parseTheme({ ...base, colors: { ...base.colors, primary: 'red' } });
      expect.unreachable();
    } catch (error) {
      expect((error as DiceError).details).toEqual({ path: 'colors.primary', received: '"red"' });
    }
  });
});

describe('migração de versão', () => {
  // A versão 1 é a primeira e ainda não tem migrações. A cadeia é testada com
  // um esquema fictício de três versões, só para este teste.
  const v1 = { schemaVersion: 1, id: 'velho', label: 'Tema antigo', colour: '#FF0000' };
  const migrations: Record<number, ThemeMigration> = {
    // v1 → v2: `label` virou `name`.
    1: ({ label, ...rest }) => ({ ...rest, schemaVersion: 2, name: label }),
    // v2 → v3: `colour` virou `colors.primary`.
    2: ({ colour, ...rest }) => ({ ...rest, schemaVersion: 3, colors: { primary: colour } }),
  };

  it('aplica as migrações em ordem até a versão atual', () => {
    expect(migrateTheme(v1, migrations, 3)).toEqual({
      schemaVersion: 3,
      id: 'velho',
      name: 'Tema antigo',
      colors: { primary: '#FF0000' },
    });
  });

  it('começa da versão do tema, não da primeira', () => {
    const v2 = { schemaVersion: 2, id: 'meio', name: 'Meio', colour: '#00FF00' };
    expect(migrateTheme(v2, migrations, 3)).toEqual({
      schemaVersion: 3,
      id: 'meio',
      name: 'Meio',
      colors: { primary: '#00FF00' },
    });
  });

  it('não altera o objeto recebido', () => {
    const input = { ...v1 };
    migrateTheme(input, migrations, 3);
    expect(input).toEqual(v1);
  });

  it('um tema na versão atual passa sem migração', () => {
    const v3 = { schemaVersion: 3, id: 'novo' };
    expect(migrateTheme(v3, migrations, 3)).toBe(v3);
  });

  it('falta de um passo da cadeia é erro claro', () => {
    expect(() => migrateTheme(v1, { 1: migrations[1]! }, 3)).toThrow(
      /não há migração da versão 2 para 3/,
    );
  });

  it('migração que não sobe a versão é erro interno', () => {
    const broken = { 1: (theme: Record<string, unknown>) => theme };
    expect(() => migrateTheme(v1, broken, 2)).toThrow(/não produziu a versão 2/);
  });

  it('versão futura é recusada', () => {
    expect(() => migrateTheme({ schemaVersion: 4 }, migrations, 3)).toThrow(
      /versão 4 é mais nova que a suportada por esta biblioteca \(3\)/,
    );
  });

  it('a versão atual do esquema é 3', () => {
    expect(THEME_SCHEMA_VERSION).toBe(3);
    expect(parseTheme(fullTheme('metal')).schemaVersion).toBe(3);
  });

  it('um tema da versão 1 continua válido e sai na versão 3, sem mais nada mudar', () => {
    const rest = fullTheme('wood');
    delete rest.faceImages;
    delete rest.sounds;
    const v1Theme: ThemeConfig = { ...rest, schemaVersion: 1 };
    expect(parseTheme(v1Theme)).toEqual({ ...rest, schemaVersion: 3 });
    expect(parseTheme(JSON.stringify(v1Theme))).toEqual({ ...rest, schemaVersion: 3 });
  });

  it('um tema da versão 2 (com imagens) continua válido e sai na versão 3', () => {
    const rest = fullTheme('glass');
    delete rest.sounds;
    const v2Theme: ThemeConfig = { ...rest, schemaVersion: 2 };
    expect(parseTheme(v2Theme)).toEqual({ ...rest, schemaVersion: 3 });
  });
});

describe('imagens das faces', () => {
  const base: ThemeConfig = { ...DEFAULT_THEME, id: 'imagens' };

  it('aceita URLs http(s), blob: e relativas', () => {
    const urls = [
      'https://cdn.exemplo.test/a.png?v=2#x',
      'HTTP://exemplo.test/a.png',
      'blob:https://exemplo.test/0f8b0a5e-1c7d-4d0a-9a53-1f3a4b5c6d7e',
      '/a.png',
      './a.png',
      '../a.png',
      'imagens/a.png',
      '//cdn.exemplo.test/a.png',
    ];
    for (const url of urls) {
      const parsed = parseTheme({ ...base, faceImages: { d6: { '1': { url } } } });
      expect(parsed.faceImages).toEqual({ d6: { '1': { url } } });
    }
  });

  it('não guarda objetos vazios', () => {
    expect(parseTheme({ ...base, faceImages: {} })).not.toHaveProperty('faceImages');
    expect(parseTheme({ ...base, faceImages: { d6: {} } })).not.toHaveProperty('faceImages');
    expect(
      parseTheme({ ...base, faceImages: { d6: {}, d8: { '8': { url: '/a.png' } } } }).faceImages,
    ).toEqual({ d8: { '8': { url: '/a.png' } } });
  });

  it('o erro de uma URL enorme não a repete em `details`', () => {
    try {
      parseTheme({ ...base, faceImages: { d6: { '1': { url: `/${'a'.repeat(5000)}` } } } });
      expect.unreachable();
    } catch (error) {
      expect((error as DiceError).details).toEqual({ path: 'faceImages.d6.1.url' });
    }
  });

  it('a aparência resolvida preenche o modo e o encaixe', () => {
    expect(resolveAppearance(base).faceImages).toEqual({});
    const resolved = resolveAppearance(
      parseTheme({
        ...base,
        faceImages: {
          d6: {
            '1': { url: '/a.png' },
            '2': { url: '/b.png', mode: 'background' },
            '3': { url: '/c.png', mode: 'background', fit: 'contain' },
            '4': { url: '/d.png', fit: 'cover' },
          },
        },
      }),
    );
    expect(resolved.faceImages).toEqual({
      d6: {
        '1': { url: '/a.png', mode: 'replace', fit: 'contain' },
        '2': { url: '/b.png', mode: 'background', fit: 'cover' },
        '3': { url: '/c.png', mode: 'background', fit: 'contain' },
        '4': { url: '/d.png', mode: 'replace', fit: 'cover' },
      },
    });
  });
});

describe('materiais', () => {
  it('os seis materiais têm presets', () => {
    expect(Object.keys(MATERIAL_PRESETS).sort()).toEqual([...MATERIALS].sort());
  });

  it('os presets são distintos entre si', () => {
    const signatures = MATERIALS.map((material) => JSON.stringify(MATERIAL_PRESETS[material]));
    expect(new Set(signatures).size).toBe(MATERIALS.length);
  });

  it('a física fica em faixas que não descontrolam a simulação', () => {
    for (const material of MATERIALS) {
      const { frictionScale, restitutionScale, density } = MATERIAL_PRESETS[material].physics;
      expect(frictionScale).toBeGreaterThan(0.5);
      expect(frictionScale).toBeLessThan(1.5);
      // Com a restituição padrão (0,45), o quique fica abaixo de 0,5.
      expect(0.45 * restitutionScale).toBeLessThan(0.5);
      expect(density).toBeGreaterThan(0.5);
      expect(density).toBeLessThanOrEqual(4);
    }
    expect(MATERIAL_PRESETS.plastic.physics).toEqual({
      frictionScale: 1,
      restitutionScale: 1,
      density: 1,
    });
  });

  it('o tema sobrepõe os padrões do material só onde foi preenchido', () => {
    const minimal = resolveAppearance({ ...DEFAULT_THEME, material: 'glass' });
    expect(minimal.opacity).toBe(MATERIAL_PRESETS.glass.appearance.opacity);
    expect(minimal.transmissive).toBe(true);
    expect(minimal.font).toBeUndefined();
    expect(minimal.emissive).toEqual({ color: '#000000', intensity: 0, target: 'numbers' });

    const full = resolveAppearance(fullTheme('glass'));
    expect(full).toMatchObject({
      texture: 'marble',
      opacity: 0.8,
      roughness: 0.25,
      metalness: 0.4,
      bevel: 0.04,
      emissive: { color: '#ff8800', intensity: 1.5, target: 'body' },
    });
  });

  it('a física do tema vem só do material', () => {
    const theme = fullTheme('metal');
    expect(materialPhysics(theme)).toEqual(MATERIAL_PRESETS.metal.physics);
    expect(materialPhysics({ ...theme, colors: DEFAULT_THEME.colors, roughness: 1 })).toEqual(
      MATERIAL_PRESETS.metal.physics,
    );
  });
});

describe('sons do tema', () => {
  const base: ThemeConfig = { ...DEFAULT_THEME, id: 'sons' };

  it('aceita cada grupo sozinho, e a ida e volta não perde nada', () => {
    const cases: NonNullable<ThemeConfig['sounds']>[] = [
      { impact: { light: ['/a.mp3'] } },
      { impact: { heavy: ['/a.mp3', '/b.mp3', '/c.mp3', '/d.mp3'] } },
      { roll: ['https://exemplo.test/a.wav'] },
      { settle: ['blob:https://exemplo.test/x'] },
      { launch: '../a.mp3' },
      { gain: 0 },
      { gain: 2 },
    ];
    for (const sounds of cases) {
      const parsed = parseTheme({ ...base, sounds });
      expect(parsed.sounds).toEqual(sounds);
      expect(parseTheme(serializeTheme(parsed))).toEqual(parsed);
    }
  });

  it('não guarda objetos vazios e devolve uma cópia das listas', () => {
    expect(parseTheme({ ...base, sounds: {} })).not.toHaveProperty('sounds');
    expect(parseTheme({ ...base, sounds: { impact: {} } })).not.toHaveProperty('sounds');
    const light = ['/a.mp3'];
    const parsed = parseTheme({ ...base, sounds: { impact: { light } } });
    expect(parsed.sounds!.impact!.light).not.toBe(light);
  });

  it('themeSoundUrls lista as URLs sem repetição', () => {
    expect(themeSoundUrls(base)).toEqual([]);
    expect(
      themeSoundUrls({
        sounds: { impact: { light: ['/a', '/b'], heavy: ['/a'] }, roll: ['/c'], launch: '/b' },
      }),
    ).toEqual(['/a', '/b', '/c']);
  });

  it.each([
    [
      'sons que não são objeto',
      { sounds: ['/a.mp3'] },
      /^Tema inválido: sounds: esperado um objeto/,
    ],
    ['campo desconhecido', { sounds: { result: {} } }, /sounds\.result: campo desconhecido/],
    [
      'impacto que não é objeto',
      { sounds: { impact: ['/a'] } },
      /sounds\.impact: esperado um objeto/,
    ],
    [
      'campo desconhecido no impacto',
      { sounds: { impact: { medium: ['/a'] } } },
      /sounds\.impact\.medium: campo desconhecido/,
    ],
    [
      'grupo que não é lista',
      { sounds: { roll: '/a.mp3' } },
      /sounds\.roll: esperada uma lista de URLs/,
    ],
    [
      'lista vazia',
      { sounds: { settle: [] } },
      /sounds\.settle: esperada uma lista com 1 a 4 URLs/,
    ],
    [
      'variações demais',
      { sounds: { impact: { light: ['/1', '/2', '/3', '/4', '/5'] } } },
      /sounds\.impact\.light: esperada uma lista com 1 a 4 URLs/,
    ],
    [
      'URL data:',
      { sounds: { impact: { heavy: ['/a.mp3', 'data:audio/wav;base64,AAAA'] } } },
      /sounds\.impact\.heavy\[1\]: esperada uma URL http\(s\), blob: ou relativa/,
    ],
    [
      'URL com espaço',
      { sounds: { roll: ['/meu som.mp3'] } },
      /sounds\.roll\[0\]: a URL não pode ter espaços/,
    ],
    ['URL que não é texto', { sounds: { settle: [42] } }, /sounds\.settle\[0\]: esperada uma URL/],
    ['lançamento em lista', { sounds: { launch: ['/a.mp3'] } }, /sounds\.launch: esperada uma URL/],
    [
      'lançamento javascript:',
      { sounds: { launch: 'javascript:alert(1)' } },
      /sounds\.launch: esperada uma URL http\(s\), blob: ou relativa/,
    ],
    [
      'ganho acima do limite',
      { sounds: { gain: 3 } },
      /sounds\.gain: esperado um número entre 0 e 2/,
    ],
    ['ganho negativo', { sounds: { gain: -0.1 } }, /sounds\.gain: esperado um número entre 0 e 2/],
    ['ganho em texto', { sounds: { gain: '1' } }, /sounds\.gain: esperado um número/],
  ])('%s aponta o caminho do campo', (_name, patch, message) => {
    expectInvalid({ ...base, ...patch }, message);
  });

  it('uma biblioteca na versão 2 recusaria o tema com sons pedindo atualização', () => {
    expect(() => migrateTheme({ ...base, schemaVersion: 3 }, { 1: (t) => t }, 2)).toThrow(
      /versão 3 é mais nova que a suportada por esta biblioteca \(2\)\. Atualize o 3dados/,
    );
  });
});
