# Plano de desenvolvimento

O desenvolvimento foi dividido em nove etapas, todas concluídas, e segue em etapas novas, uma de cada vez. **Cada etapa terminou com uma parada para aprovação**: nenhuma etapa começa automaticamente, e isso vale para qualquer trabalho novo. Uma funcionalidade só é considerada concluída depois de validada pelos critérios de aceite.

| Etapa | Tema                   | Estado       |
| ----- | ---------------------- | ------------ |
| 1     | Fundação               | ✅ Concluída |
| 2     | Primeiro d6 funcional  | ✅ Concluída |
| 3     | Dados poliédricos      | ✅ Concluída |
| 4     | Resultados controlados | ✅ Concluída |
| 5     | Materiais e temas      | ✅ Concluída |
| 6     | Sonorização            | ✅ Concluída |
| 7     | Efeitos visuais        | ✅ Concluída |
| 8     | API e integração       | ✅ Concluída |
| 9     | Otimização e validação | ✅ Concluída |
| 10    | Imagens nas faces      | ✅ Concluída |
| 11    | Sons próprios por dado | ✅ Concluída |
| 12    | Som no resultado       | Planejada    |

## Como retomar o trabalho

Este documento basta para continuar o projeto em uma sessão nova, sem depender de conversas anteriores.

**Onde estamos.** As etapas 1 a 11 estão concluídas (versão 0.11.0). A Etapa 12 (som no resultado) está planejada ([Etapa 12](#etapa-12--som-no-resultado-planejada)) e, como todas, só começa com pedido do responsável pelo projeto. Fora delas, os candidatos estão em "Decisões pendentes" e em "Pendências conhecidas".

**O que ler, nesta ordem:**

1. Este documento: a seção da última etapa e as "Pendências conhecidas".
2. [PROJECT_BRIEF.md](PROJECT_BRIEF.md): a especificação original. Cada etapa abaixo aponta as seções relevantes.
3. [ARCHITECTURE.md](ARCHITECTURE.md): módulos, ciclo de vida de uma rolagem e limitações.
4. [API.md](API.md): o que existe hoje e o que está apenas proposto.
5. Os [ADRs](adr/): as decisões já tomadas e seus motivos. Não as refaça sem necessidade.
6. [BENCHMARKS.md](BENCHMARKS.md): medições e o hardware em que foram feitas.

**Como conduzir uma etapa:**

1. Apresente um plano curto da etapa (o que será construído, como se liga ao que existe e quais decisões cabem ao responsável pelo projeto) e **aguarde a aprovação**.
2. Implemente só essa etapa. Não adiante funcionalidades de etapas futuras.
3. Valide: `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`, `npm run test:e2e` e, quando a etapa mexer na API pública ou no empacotamento, `npm run test:consumer`. Meça com `npm run bench` (física, em Node) e `npm run bench:browser` (motor completo, no navegador) quando a etapa afetar desempenho ou convergência.
4. Atualize a documentação: este plano (critérios com evidência, desvios e descobertas), `API.md`, `ARCHITECTURE.md`, `INTEGRATION_GUIDE.md`, `CHANGELOG.md`, um ADR novo para cada decisão relevante, e a versão em `package.json` e `src/version.ts`.
5. Pare e relate: critérios de aceite com evidência, desvios do plano com o motivo, e ressalvas. Aguarde a aprovação antes da etapa seguinte.

**Regras de trabalho:**

- Commit só quando pedido. Push só quando pedido, em pedido separado.
- Documentação em PT-BR; identificadores e nomes de API em inglês; comentários de código em português.
- Licença MIT: só assets redistribuíveis (CC0 de preferência), registrados em [assets/CREDITS.md](../assets/CREDITS.md) antes de entrar.
- Não consultar nem copiar código, modelos, texturas ou sons de outros VTTs. O Dice So Nice é AGPL.
- Não adicionar dependência sem justificar. Não inventar APIs: conferir a documentação e as versões instaladas (`three` está fixo em 0.187.0, sem `^`).
- Medições sempre reais e com o hardware identificado. Nada de meta de desempenho fictícia.
- Uma funcionalidade só está concluída depois de validada.
- Regras centrais do motor: o valor é decidido antes da animação; a aparência nunca participa do cálculo do resultado; uma rolagem só conclui depois de conferir o que está na tela; regras de RPG não entram no motor.

**Ambiente:** Node ≥ 22.12 e npm. O playground roda com `npm run dev` em `http://localhost:5173`. Os testes de navegador usam o headless shell do Playwright com WebGL por software; ver as observações da Etapa 1. Não edite `src/`, `playground/` nem `package.json` enquanto um teste de navegador roda: o servidor de desenvolvimento recarrega a página e o teste cai.

## Etapa 1 — Fundação ✅

Estrutura do projeto, tooling, contratos do núcleo (tipos, eventos, erros, RNG) e documentação inicial.

| Critério de aceite                                   | Evidência                                                                 |
| ---------------------------------------------------- | ------------------------------------------------------------------------- |
| `typecheck`, `lint`, `test` e `build` passam         | Executados em 2026-11-23, sem erros.                                      |
| O lint barra import cruzado indevido                 | `tests/unit/boundaries.test.ts` (todos os pares de módulos e os pacotes). |
| O RNG passa em teste qui-quadrado                    | `tests/unit/random.test.ts`, para 4, 6, 8, 10, 12, 20 e 100 faces.        |
| O Rapier inicializa e simula sob Vitest em Node      | `tests/integration/rapier.test.ts`.                                       |
| O playground abre e o smoke test do Playwright passa | `tests/e2e/smoke.spec.ts`, incluindo WebGL 2 no navegador de teste.       |

Observações registradas nesta etapa:

- **Ambiente de validação:** Windows 11, Node 24.21, npm 11.19.
- **Playwright:** nesta máquina o Chrome completo do Playwright (`channel: 'chromium'`, build 1255) não inicia: o Windows reporta erro de configuração lado a lado. O headless shell padrão funciona e oferece WebGL 2 por SwiftShader, e é o que os testes usam. `PLAYWRIGHT_CHANNEL=chromium` troca o canal quando necessário.
- **TypeScript 6.0.3** em vez do 7: o `typescript-eslint` 8.74 ainda exige `<6.1`.

## Etapa 2 — Primeiro d6 funcional ✅

Geometria do d6, pré-simulação com gravação, reprodução na tela, leitura de face e o primeiro corte da fachada `DiceEngine` (`create`, `roll`, `cancel`, `clear`, `on`, `destroy`).

| Critério de aceite                                                   | Evidência                                                                                                                        |
| -------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| 1.000 pré-simulações sem resultado ambíguo aceito                    | `tests/integration/presimulation.test.ts`: 1.000 simulações, 3.496 dados, todos assentados (alinhamento ≥ 0,999) e sobre a mesa. |
| O valor lido corresponde à face para cima em 100% dos casos          | Mesmo teste, com verificação geométrica independente: os vértices da face lida são os quatro mais altos.                         |
| Rolagem visível no playground, em overlay transparente               | `tests/e2e/roll.spec.ts` (5 testes) e inspeção visual no navegador: os números desenhados correspondem aos valores pedidos.      |
| Tempo de pré-simulação medido e registrado com o hardware            | [BENCHMARKS.md](BENCHMARKS.md).                                                                                                  |
| Custo do build determinístico do Rapier medido e decisão documentada | [ADR 0006](adr/0006-rapier-deterministico.md): 0% a 5% mais lento; adotado.                                                      |

Mudanças de escopo em relação ao plano:

- **Reorientação por simetria antecipada para o d6.** O ADR 0002 exige que o valor seja decidido antes da animação também no modo autônomo, e isso só é possível com a reorientação. Ela foi implementada de forma genérica (o grupo de simetria é calculado a partir da geometria) e validada para o d6: as 36 combinações de valor pedido e face em que o dado caiu, e a falha quando a malha diverge. Como o caminho é o mesmo, `values` já funciona para o d6.
- **Chanfro das arestas adiado.** Os dados têm arestas vivas. O chanfro genérico para poliedros convexos entra junto com os demais dados (Etapa 3).

Descobertas desta etapa:

- **A capacidade depende da área.** Rolagens densas não convergem (os dados param uns sobre os outros) e falham com `SIMULATION_FAILED`. O teto foi fixado em 30 dados por rolagem, o maior valor que convergiu na área de referência; números em [BENCHMARKS.md](BENCHMARKS.md).
- **Dois defeitos de lançamento corrigidos por medição:** dados podiam nascer sobrepostos perto das paredes (pego por teste), e muitos dados caíam empilhados.
- **A primeira rolagem da página é mais lenta** (95 ms contra ~5 ms), pelo aquecimento do WASM.
- **Eventos de colisão são só de início de contato.** O rolar contínuo de um dado não gera eventos. Na Etapa 6 o áudio passou a reconstruir os tombos a partir da trajetória; o evento continua igual.

## Etapa 3 — Dados poliédricos ✅

d4, d8, d10, d12, d20, d100 e dados personalizados; chanfro das arestas.

| Critério de aceite                                               | Evidência                                                                                                                                                      |
| ---------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Planaridade, convexidade e casco convexo de cada dado            | `tests/unit/all-dice.test.ts` (planaridade e convexidade, por face) e `tests/integration/all-dice.test.ts` (casco criado pelo Rapier).                         |
| Leitura correta para toda face de todo dado                      | `all-dice.test.ts`: cada face é lida com sua direção para cima; cada posição de repouso tem leitura plana e distinta. Com física: 200 pré-simulações por tipo. |
| Grupo de simetria: 12 (d4), 24 (d6, d8), 10 (d10), 60 (d12, d20) | `all-dice.test.ts`, mais a troca de qualquer face por qualquer outra em todos os pares.                                                                        |
| O d100 compõe todos os valores de 1 a 100                        | `tests/unit/d100.test.ts` (bijeção e uniformidade) e teste do motor exibindo os 100 valores, com dezena e unidade conferidas.                                  |
| Dado personalizado inválido é rejeitado com erro claro           | `tests/unit/validate-die.test.ts`: 17 casos de rejeição, cada um com a mensagem esperada.                                                                      |

Além dos critérios:

- **Cada valor de cada dado é exibido quando pedido**, de ponta a ponta com física real (`tests/integration/all-dice.test.ts`), e no navegador (`tests/e2e/roll.spec.ts`).
- **Inspeção visual** no playground: números corretos em todos os poliedros, inclusive o d4 lido pelo vértice e o d100 em dois dados.
- **Malha chanfrada** verificada para todos os dados: fechada, voltada para fora e contida no sólido da física.

Descobertas desta etapa:

- **Dados grandes convergem pior.** Com 20 d12 ou d20 na área de referência, a pré-simulação precisa de cerca de 3 tentativas e falhou em 1 de 200 rolagens; números em [BENCHMARKS.md](BENCHMARKS.md). É o principal motivo para a recuperação da Etapa 4.
- **A perspectiva dependia do tamanho do elemento.** Em containers baixos a câmera ficava colada nos dados e os deformava. A câmera passou a ficar a distância fixa.
- **Dados altos eram cortados junto às bordas.** A margem das paredes passou a cobrir o dado mais alto.
- **Um sólido sem faces opostas não pode ser lido pela face de cima.** A validação recusa esse caso (por exemplo, uma bipirâmide triangular) em vez de aceitar um dado que nunca convergiria.

## Etapa 4 — Resultados controlados ✅

Validação para todos os dados, dados sem simetria entre todas as faces e recuperação quando a simulação não converge.

| Critério de aceite                                           | Evidência                                                                                                                                                           |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Para cada dado e cada valor, o valor exibido é o pedido      | `tests/integration/all-dice.test.ts` (todos os valores, com física real) e `tests/unit/all-dice.test.ts` (todos os pares de face pedida e face em que o dado caiu). |
| Teste no navegador lendo a orientação real da malha          | `tests/e2e/mesh-orientation.spec.ts`: lê cada malha da cena e calcula, fora do motor, a face que está para cima.                                                    |
| Divergência forçada gera `rollFailed`, nunca `rollCompleted` | `tests/integration/engine.test.ts`: malha girada e malha inclinada.                                                                                                 |
| Rolagens densas que falhavam concluem com `recovered: true`  | `tests/integration/recovery.test.ts`; capacidade medida de novo em [BENCHMARKS.md](BENCHMARKS.md).                                                                  |
| Limitações documentadas                                      | [ADR 0008](adr/0008-recuperacao-e-lancamento-dirigido.md) e [ARCHITECTURE.md](ARCHITECTURE.md).                                                                     |

Mudanças em relação ao plano, ambas motivadas por medição:

- **Empurrão em vez de tombamento animado.** O plano previa aproveitar a melhor tentativa e animar o dado até a face plana mais próxima. Isso não respeitaria a física (o dado giraria atravessando o vizinho). No lugar, a simulação dá um empurrão no dado que parou mal e ele volta a rolar.
- **A busca sozinha não basta para dados sem simetria.** O plano previa repetir a simulação até o dado cair na face certa. Para faces raras isso não converge: um tijolo cai de ponta em cerca de 5% dos lançamentos, e 60 tentativas falhavam. Depois de seis tentativas comuns, o motor passa a lançar o dado já voltado para a face desejada, com pouco giro.

Também entrou nesta etapa `engine.getDiceOnTable()`, necessário para o teste de navegador e útil para posicionar elementos da aplicação junto aos dados.

Descobertas desta etapa:

- **A recuperação resolve os casos realistas.** Com 20 dados em 8×8, as falhas caíram de 145 para 9 em 150 rolagens; com 30 dados em 13×9, de 112 para zero; com 20 d12 em tela cheia, o p95 da espera caiu de 309 ms para 72 ms.
- **Densidades extremas continuam um limite.** Abaixo de cerca de 3 unidades² por dado ainda há falhas e esperas de centenas de milissegundos.
- **O limite de 30 dados foi mantido.** 30 d20 convergem sempre na área de referência; 50 d20 falham em 9% das vezes.
- **A primeira rolagem da página era até dez vezes mais lenta.** Com busca, chegou a 552 ms no navegador. O motor agora aquece a física ao ser criado, e a mesma rolagem leva 69 ms.
- **O lançamento dirigido é visível.** No tijolo de exemplo ele aparece em um terço das rolagens autônomas. É a principal ressalva para quem criar dados sem simetria.

## Etapa 5 — Materiais e temas ✅

Seis materiais, tema serializável e versionado, `presentation` e `quality`, e o painel de personalização. Decisões em [ADR 0009](adr/0009-temas-e-materiais.md).

| Critério de aceite                          | Evidência                                                                                                                                                                                                                                                   |
| ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Serialização de ida e volta sem perda       | `tests/unit/theme.test.ts`: tema completo e mínimo de cada material; `parseTheme(serializeTheme(t))` igual a `t`, JSON estável e opcionais ausentes preservados.                                                                                            |
| Tema inválido rejeitado com erro claro      | Mesmo arquivo: tabela de casos inválidos, cada um com a mensagem e o `details.path` esperados (`INVALID_THEME`). No navegador, `tests/e2e/themes.spec.ts` mostra a mensagem no painel.                                                                      |
| Migração de versão testada                  | Mesmo arquivo: cadeia sintética v1 → v2 → v3 (renomear um campo, mover outro para `colors`), início a partir da versão do tema, versão mais nova recusada, passo ausente recusado e migração que não sobe a versão recusada.                                |
| Capturas visuais de referência por material | `tests/visual/materials.spec.ts`: 10 capturas (os sete temas no overlay em qualidade média, vidro e cristal na bandeja em qualidade alta, Esperança e Medo lado a lado), estáveis em duas execuções seguidas.                                               |
| Alterar o tema não altera nenhum resultado  | `tests/integration/themes.test.ts`: o mesmo pedido, sem tema e com os seis materiais, dá os mesmos valores e faces nos modos controlado e autônomo, com trajetórias diferentes. `tests/e2e/themes.spec.ts` confere o mesmo pela orientação real das malhas. |

Além dos critérios:

- **Esperança e Medo distinguíveis:** dois d12 com temas diferentes na mesma rolagem (captura `esperanca-medo` e teste de integração das aparências).
- **Trocar o tema com dados na mesa** redesenha sem mover os dados (integração e navegador).
- **Tema desconhecido** usa o padrão e avisa uma vez no console.
- **Salvar e carregar aparências:** o painel salva no navegador, exporta e importa JSON; testado de ponta a ponta com recarga da página.
- **Inspeção visual** no navegador embutido: os seis materiais, números legíveis, Esperança e Medo, bandeja e edição ao vivo.

Mudanças em relação ao plano:

- **"Formato geométrico" virou a largura do chanfro (`bevel`).** A forma do dado vem do tipo; mudá-la por tema mudaria a física e a leitura de faces, que não podem depender da aparência.
- **Campo novo `emissive.target`** (`numbers` ou `body`): sem ele a emissão só podia acender o dado inteiro, e o caso útil (números que brilham, como no Medo) ficava de fora.
- **Transmissão só na bandeja com qualidade alta**, não em toda qualidade alta. No overlay a passada de transmissão não enxerga a página e deixava o vidro leitoso.
- **Mapa de ambiente inclinado.** O `RoomEnvironment` tem uma luz de teto que, refletida, apagava os números das faces de cima em cristal e metal.
- **Migração testada com uma cadeia sintética.** Só existe a versão 1; o teste exercita o mecanismo com migrações de exemplo, e `THEME_MIGRATIONS` continua vazio.
- **`npm run bench` com `--silent=false`.** Sem a opção, a saída das medições não aparecia no terminal.

Descobertas desta etapa:

- **O atrito pesa na convergência.** Com 20 d20, a madeira com atrito × 1,3 precisava de empurrão corretivo em 41% das rolagens, contra 22% do plástico; o valor foi reduzido para × 1,15 (30%). Zero falhas em 7.200 rolagens com os seis materiais; números em [BENCHMARKS.md](BENCHMARKS.md#por-material-etapa-5).
- **O aviso do three 0.187** sobre `PCFSoftShadowMap` (removido): o padrão `PCFShadowMap` é usado.
- **O vidro precisa de fundo.** Na bandeja, vidro e cristal com transmissão mostram o feltro escuro e ficam escuros; a opacidade do tema passou a pesar só metade na transmissão, e a absorção foi suavizada. Continua mais sóbrio que no overlay.

## Etapa 6 — Sonorização ✅

Áudio contextual com Web Audio: lançamento, impactos, tombos e estabilização, planejados a partir da gravação; amostras CC0 da Kenney com síntese de reserva; limite de vozes; desbloqueio por gesto; painel de áudio. Decisões em [ADR 0010](adr/0010-audio.md).

| Critério de aceite                           | Evidência                                                                                                                                                                                                                                                                                                                                                                              |
| -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Nenhum `AudioContext` com o áudio desligado  | `tests/unit/audio.test.ts`: desligado na criação, nenhum contexto, nenhum `fetch` e nenhum ouvinte de gesto, mesmo com gestos e chamadas de `play`. `tests/integration/audio.test.ts`: motor com áudio desligado rola sem criar contexto. `tests/e2e/audio.spec.ts`: com `?audio=off`, o construtor de `AudioContext` instrumentado nunca é chamado, nem depois de cliques e rolagens. |
| Limite de vozes respeitado com 20 dados      | `tests/integration/audio.test.ts`: 20 dados com física real e limites de 16, 8 e 4 vozes; nenhum instante com mais vozes audíveis que o limite. `tests/e2e/audio.spec.ts`: 3 rolagens de 20 dados no Chromium, contando `start` e `stop` reais das fontes; pico de 16 vozes.                                                                                                           |
| Mapeamento de intensidade para ganho testado | `tests/unit/audio.test.ts`: curva monotônica, silêncio abaixo de 0,02, faixa de 36 dB, atenuação por dados em movimento e por repetição, limites de ganho e altura das variações.                                                                                                                                                                                                      |
| `assets/CREDITS.md` completo                 | `tests/unit/credits.test.ts`: todo arquivo de `assets/` está creditado e todo crédito tem arquivo; os sons são exatamente os que o motor carrega; todos CC0, de kenney.nl, com pacote e arquivo de origem.                                                                                                                                                                             |

Além dos critérios:

- **O áudio não muda o resultado:** com e sem áudio, mesmos valores e trajetórias (integração). As variações usam uma semente derivada da rolagem, nunca o RNG dos valores.
- **Autoplay:** o contexto só nasce no primeiro gesto (navegador e unidade); `roll()` chamado dentro de um clique também desbloqueia.
- **Cancelar, limpar, nova rolagem e `destroy`** interrompem os sons; `destroy` fecha o contexto.
- **Arquivo que não carrega** cai na síntese, com um aviso no console.
- **Perfil sonoro:** `soundProfile` do tema tem efeito; perfil desconhecido usa o do material e avisa uma vez.
- **Painel de áudio** no playground: ligar, volume, superfície, impactos de teste por perfil e intensidade, sons especiais, estado, origem dos sons e vozes medidas.

Mudanças em relação ao plano:

- **Amostras gravadas da Kenney**, por decisão do responsável pelo projeto, e não só síntese. São 37 WAV (1,2 MB) em `assets/sounds/`, convertidos por `scripts/convert-sounds.js`. A síntese ficou como reserva.
- **Tombos reconstruídos da trajetória**, não de eventos de força do Rapier: a física e as gravações não mudaram. Um tombo é um vértice novo do dado tocando a mesa enquanto ele rola.
- **API maior que a prevista:** além de `setEnabled`, `setVolume` e `unlock`, há `setSurface`, `play`, `playImpact`, `registerSound` e `getStats`. Os três últimos servem ao painel, aos testes e aos sons de destaque da aplicação.
- **Código de erro novo**, `ASSET_LOAD_FAILED`, para `registerSound`.
- **Pré-carga na criação do motor.** Com o áudio ligado, os arquivos são baixados logo e decodificados em paralelo no desbloqueio; sons pedidos antes do banco ficar pronto são agendados assim que ele fica, se não estiverem atrasados demais.
- **`?audio=off`** no playground, para o teste de navegador sem áudio.
- **Versão do `package-lock.json`** estava em 0.4.0; corrigida junto com a 0.6.0.

Descobertas desta etapa:

- **A primeira rolagem depois do desbloqueio saía muda:** todos os sons caíam enquanto o banco decodificava. Daí o agendamento adiado e a decodificação paralela (cerca de 186 ms → 117 ms).
- **Com 20 dados, muitos sons ficam de fora.** No navegador, 3 rolagens de 20 dados tocaram 185 sons e descartaram 270 pelo limite de 16 vozes. Os descartados são os mais fracos, mas o limite é perceptível. Números em [BENCHMARKS.md](BENCHMARKS.md#áudio-etapa-6).
- **Duas execuções completas de `npm run test:e2e` falharam com páginas paradas em "iniciando…"**, e as quatro seguintes passaram sem mudança. A causa não foi identificada.
- **O planejamento custa de 0,1 ms (1 dado) a 4 ms (30 dados)** na mediana e roda antes do primeiro quadro.

## Etapa 7 — Efeitos visuais ✅

Camada de efeitos em grupo próprio na cena: dez efeitos internos, gatilhos declarados no pedido com condição por dados, chamada direta, presets da aplicação, efeitos de tema, níveis `off`/`reduced`/`full`/`auto` e painel de efeitos. Decisões em [ADR 0011](adr/0011-efeitos-visuais.md).

| Critério de aceite                                           | Evidência                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Disparo por evento e por chamada                             | `tests/unit/effect-trigger.test.ts`: validação dos gatilhos, RNG não consumido e `planEffectTriggers` (tipo, `role`, valor, ids, d100 pelo valor lógico). `tests/integration/effects.test.ts`, com Rapier real: `settled` no quadro em que o dado para, `start` junto com `rollStarted`, `completed` antes de `rollCompleted`, modos autônomo e controlado, efeitos de tema e `trigger()` direto. `tests/e2e/effects.spec.ts`: gatilho do pedido pelo formulário e botões do painel no navegador. |
| No `off`, nenhum objeto de efeito é criado na cena           | `tests/unit/effects.test.ts`: nenhum grupo, objeto ou recurso, por mais disparos que receba. Integração: rolagens com gatilhos, temas com efeitos e `trigger()`, sem `addObject` nem grupo. E2E com `?effects=off`: `created`, `objects`, `active` e `particles` em zero depois de rolagens e de clicar em todos os botões do painel.                                                                                                                                                             |
| `reduced` respeitado, inclusive por `prefers-reduced-motion` | Unidade: no `reduced`, nenhum `Points` e nenhum quadro pedido por efeitos parados; `auto` segue a preferência e a mudança dela; nível explícito vale acima. E2E com `page.emulateMedia({ reducedMotion: 'reduce' })`: o automático vira reduzido, `critical` e `aura` não criam partículas, e o nível volta a completo quando a preferência muda, sem recarregar. Capturas `critico-falha-reduzido` e `critico-falha-completo`.                                                                   |
| Descarte de recursos verificado                              | Unidade: `created === disposed` ao fim de cada efeito, em `stop`, `stopForDice`, `stopAll` e `dispose`; texturas compartilhadas liberadas com o último uso. Integração: rolagem substituída, cancelamento, `clear`, 20 rolagens e `destroy`. E2E: depois de 20 rolagens com `critical` e `trail`, `renderer.info.memory` (geometrias e texturas) volta ao valor de antes; durante os efeitos ele é maior, então a medição enxerga os efeitos.                                                     |

Além dos critérios:

- **O efeito não muda o resultado:** o mesmo pedido, com e sem efeitos, dá os mesmos valores, faces e trajetórias; os dados não se mexem enquanto efeitos animam depois da conclusão (integração).
- **Laço de render:** um efeito animado mantém o laço depois de `rollCompleted` e o libera ao terminar; um efeito parado é desenhado uma vez e removido por temporizador (integração).
- **Efeito desconhecido** no pedido, no tema ou em `trigger` avisa uma vez e não falha a rolagem.
- **Limites:** teto de partículas somando todos os efeitos, um flash a cada 400 ms, a mesma semente produz as mesmas partículas (unidade).
- **Capturas de referência dos efeitos:** `tests/visual/effects.spec.ts`, 3 capturas com relógio parado (crítico, falha e fogo em `full` e em `reduced`; brilho da Esperança e aura do Medo), estáveis em duas execuções seguidas. As 10 capturas de materiais continuam iguais.
- **Custo de CPU por quadro:** menos de 0,05 ms no p95 com 30 dados em `critical`; números em [BENCHMARKS.md](BENCHMARKS.md#efeitos-etapa-7).
- **Inspeção visual** pelas capturas do Playwright: o halo aditivo funciona sobre o canvas transparente do overlay.

Mudanças em relação ao plano:

- **Rastro feito de partículas, não de fita.** O plano previa `ribbon.ts`. As partículas deixadas pelo caminho, em quantidade proporcional à distância percorrida, dão um rastro parecido com o mesmo emissor dos outros efeitos, sem refazer geometria a cada quadro.
- **Arquivos diferentes dos previstos:** em vez de `primitives/` e `textures.ts`, as peças estão em `parts.ts` e as texturas e a contagem de recursos em `resources.ts`.
- **`failure` mais forte que o previsto:** o anel vermelho tênue sumia sobre mapas escuros. Ganhou opacidade, um halo e fumaça mais clara e densa.
- **No `reduced`, `burst` tem um anel que some devagar.** É a única animação do nível: só opacidade, sem movimento.
- **Mudar o nível interrompe os efeitos em andamento**, em vez de convertê-los para o nível novo.
- **API um pouco maior:** além do previsto, `levelSetting` (o nível pedido, inclusive `auto`) e `has(nome)`.
- **`?effects=off|reduced|full`** no playground, para os testes e as capturas. As capturas de materiais passaram a usar `effects=off`, porque Esperança e Medo agora têm efeitos de tema.
- **O teste de memória de GPU lê `renderer.info.memory` por um caminho interno** do motor, em vez de um gancho de teste exposto. O motor não expõe o renderer, e um gancho público só para o teste não se justificava.

Descobertas desta etapa:

- **A intensidade não alcançava anel e halo.** Só as partículas respondiam a `intensity`, então `highlight`, `glow` e todo efeito no `reduced` ignoravam a opção. Encontrado ao documentar a API; corrigido (opacidade e tamanho) e coberto por teste.
- **O painel do navegador embutido, oculto, quase não anima:** o `requestAnimationFrame` cai para cerca de 4 quadros por segundo, e o fogo parecia não aparecer. Não é defeito do motor; a inspeção visual foi feita pelas capturas do Playwright.
- **Efeitos parados não podem manter o laço de render ligado:** um halo de 2,5 s no `reduced` desenharia 150 quadros iguais. Daí o temporizador.
- **O comentário de `ThemeConfig.soundProfile`** ainda dizia "sem efeito", desde a Etapa 6; corrigido junto com o de `effects`.

## Etapa 8 — API e integração ✅

Protocolo de mensagens de um servidor externo (`engine.remote`), fila de rolagens, `getState()` e `getStats()`, painel de integração com servidor simulado, projetos de exemplo em JavaScript e TypeScript, teste de consumo do pacote empacotado e verificação de `destroy()` no navegador. Decisões em [ADR 0012](adr/0012-mensagens-remotas-e-fila.md).

Decisões do responsável pelo projeto, ao aprovar a etapa: fila por padrão (com `replace` como opção) e resultado à vista por um tempo mínimo; `visibility` só repassada; trajetórias iguais entre clientes ficam para depois.

| Critério de aceite                                                  | Evidência                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Testes de mensagem duplicada, fora de ordem e cancelamento obsoleto | `tests/unit/remote.test.ts` (38 testes): validação do envelope campo a campo e regras do sequenciador (mesma sequência, mesmo `rollId`, fora de ordem, antes da limpeza, limpeza atrasada, `maxAgeMs`, cancelamento antes do pedido, buracos, salas independentes, histórico limitado, `reset`). `tests/integration/remote.test.ts` (19 testes, Rapier real): mensagem repetida gera uma rolagem só; pedido atrasado nunca aparece; **dois clientes recebendo as mesmas mensagens em ordens diferentes terminam com a mesma rolagem na mesa**; cancelamento antes do pedido, durante a animação, na fila e depois do fim (`already-finished`, os dados ficam); `table.cleared`; recusas sem lançar. No navegador, `tests/e2e/integration.spec.ts` (4 testes) exercita o painel: rajada em ordem inversa, repetição, cancelamento antes do pedido e mensagem sem valores. |
| Exemplos mínimos em JavaScript e TypeScript funcionando             | `examples/javascript` e `examples/typescript`. `npm run test:consumer` instala o pacote empacotado em cópias fora do repositório, compila (TypeScript com `tsc` estrito e `skipLibCheck: false` antes do Vite) e abre cada um no navegador: rolagem autônoma e mensagem do servidor exibindo `servidor-1: 17 (total 17)`, sons servidos com status 200, sem erros nem avisos no console.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `destroy()` libera todos os recursos                                | `tests/e2e/destroy.spec.ts`: um motor com áudio, efeitos e bandeja, destruído no meio de uma animação com rolagem na fila. Depois do `destroy`: `info.memory` do three com 0 geometrias e 0 texturas; recursos dos efeitos criados = liberados; canvas removido; ouvintes em `window`, `document` e `MediaQueryList`, `requestAnimationFrame` e `ResizeObserver` iguais aos de antes da criação; `AudioContext` fechado; contextos WebGL perdidos; `roll` resolve com `ENGINE_DESTROYED` e as pendentes com `destroyed`. Segundo teste: 20 ciclos de criar, rolar e destruir, com os 20 contextos perdidos e nenhum aviso "Too many active WebGL contexts".                                                                                                                                                                                                              |
| Teste de consumo em um projeto mínimo externo                       | `scripts/test-consumer.js` (`npm run test:consumer`): `npm pack` (0.8.0: 100 arquivos, 1.102.214 bytes), instalação com o bundler do consumidor, Rapier num pedaço separado do de entrada, sons copiados para `dist/sounds/` e `tests/consumer/example.spec.ts` nos dois exemplos.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `API.md` e `INTEGRATION_GUIDE.md` completos                         | Nada mais está marcado como proposto em `API.md`: protocolo, recibos e motivos, fila, estado, estatísticas, motivos de cancelamento e tipos públicos. O guia ganhou as seções Multiplayer, Rolagens simultâneas e Projetos de exemplo.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |

Além dos critérios:

- **Fila:** `tests/integration/queue.test.ts` (21 testes) cobre a espera com `holdMs` medido a partir do `rollCompleted`, a ordem dos eventos, valores autônomos decididos no pedido, cancelamento na fila e na mesa, `maxPending`, `clear`, `destroy`, pedido inválido fora da fila, modo `replace` e validação das opções.
- **Estado e estatísticas:** `getState()` é uma cópia serializável (`JSON.parse(JSON.stringify())` igual ao original e alterá-la não muda o motor); `getStats().simulation` soma as medições de cada rolagem.
- **Validação completa** em 2026-11-24: `typecheck`, `lint`, `npm test` (30 arquivos, 858 testes), `build`, `npm run test:e2e` (53 testes, inclusive as 13 capturas de referência) e `npm run test:consumer`.
- **Playground conferido no navegador:** o registro mostrou rolagem aplicada, pedido obsoleto fora de ordem, cancelamento antes do pedido, repetida e mensagem recusada com `INVALID_MESSAGE`, com a fila funcionando.

Mudanças em relação ao plano:

- **Envelope como união discriminada**, não um formato único: `table.cleared` não tem `rollId`, `visibility` só existe no pedido e é opcional (padrão `public`), e `payload` tem forma definida.
- **`values` obrigatórios** em rolagens remotas: o servidor é a autoridade.
- **Código de erro novo**, `INVALID_MESSAGE`, separado de `INVALID_REQUEST`: o primeiro é do envelope, o segundo da rolagem.
- **Motivo de cancelamento novo**, `remote`. `metadata` ganhou `sequence` e `sentAt`.
- **`cancel()` sem `rollId` cancela só a rolagem em andamento**, não a fila. `durationMs` inclui a espera na fila.
- **Tipos públicos separados do three e do Rapier**, em `renderer/types.ts`, `physics/types.ts` e `effects/types.ts` (ver descobertas).
- **`destroy()` chama `forceContextLoss()`** (ver descobertas).
- **Escolha de fila ou substituição no playground** (`?concurrency=replace`), para o teste de navegador do modo `replace`.
- **Os exemplos usam Vite**, a mesma ferramenta do projeto, sem dependência nova na raiz. O teste de consumo baixa three, Rapier, Vite e TypeScript do registro do npm quando não estão no cache local.

Descobertas desta etapa:

- **`destroy()` não liberava o contexto WebGL.** `WebGLRenderer.dispose()` não perde o contexto, e o Chromium mantém cerca de 16 vivos. No teste de 20 ciclos, só 4 contextos foram perdidos, todos por descarte forçado do navegador. Corrigido com `forceContextLoss()` no descarte do renderer.
- **As declarações publicadas arrastavam os tipos do three e do Rapier.** O exemplo em TypeScript não compilava: TS7016 (sem `@types/three`) e TS2550 (`Symbol.dispose` nas declarações do Rapier). Nenhum teste anterior compilava um consumidor fora do repositório.
- **O teste de efeitos "disparo por chamada pelos botões do painel" falhou uma vez** numa execução completa sob carga (esperava 3 efeitos ativos, havia 1: a explosão expirou antes da leitura). Passa isolado e não envolve a fila.
- **A string `rawworld_new` some no bundle minificado**, então o teste de consumo reconhece o pedaço do Rapier pelo tamanho (WASM embutido, mais de 2 MB).
- **O WebGL por software do teste avisa "GPU stall due to ReadPixels"** no console; o teste de consumo ignora só essas mensagens do driver.

## Etapa 9 — Otimização e validação ✅

Pré-simulação fatiada, medição dos quadros, qualidade automática, teto de quadros, perda e restauração do contexto gráfico, física ajustável em uso, painéis de física e de desempenho, modo de benchmark e limites definidos por medição. Decisões em [ADR 0013](adr/0013-desempenho-e-contexto-grafico.md); números em [BENCHMARKS.md](BENCHMARKS.md).

Decisões do responsável pelo projeto, ao aprovar a etapa: pré-simulação na thread principal, cedendo o controle ao navegador (sem Web Worker); a rolagem conclui mesmo sem contexto gráfico; `engine.setPhysics()` como API nova; medir nesta máquina e deixar o benchmark pronto para outra, com os limites provisórios até lá.

| Critério de aceite                                                              | Evidência                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `docs/BENCHMARKS.md` com o hardware identificado; limites a partir das medições | [BENCHMARKS.md](BENCHMARKS.md#limites): limites de uso (30 dados por rolagem, área mínima por dado pequeno e grande, quantidade sem espera perceptível) e limites aceitáveis (maior trecho da pré-simulação, quadros por segundo, falhas, memória), cada um com a medição que o sustenta. Ambientes medidos, identificados pelo próprio benchmark: GPU dedicada (RTX 5060), GPU integrada (Intel UHD), WebGL por software, e os três com a CPU desacelerada em 4× e 6×. **Ressalva:** é um computador só; os limites estão marcados como provisórios.                                                                                                                                                                                         |
| Teste de perda e restauração de contexto                                        | `tests/e2e/context-loss.spec.ts` (3 testes), com `WEBGL_lose_context`: perda no meio da animação com efeito na tela (a rolagem conclui com os valores oficiais, os efeitos saem com os recursos liberados, nada é pintado; na volta os dados reaparecem e uma rolagem nova funciona); perda com a mesa parada, duas vezes, na bandeja em qualidade alta com vidro, cristal e metal (a imagem volta igual, com menos de 0,5% de pixels diferentes, e as contagens de geometrias e texturas na GPU são as mesmas; `destroy()` depois disso zera tudo); rolagem pedida sem contexto. `tests/integration/performance.test.ts` cobre o motor com um renderer falso. Conferido também à mão no navegador com GPU real.                              |
| Sem crescimento de memória em 200 rolagens seguidas                             | `tests/e2e/memory.spec.ts`: 21 rolagens de aquecimento e mais 200, com som, efeitos e bandeja, medindo depois de coletas de lixo forçadas. Em quatro execuções: memória fora do heap de −1 a 0 KB; geometrias (22), texturas (35), ouvintes (101), recursos de efeitos e vozes idênticos; heap de JS 3,3 MB menor em três e 1 MB maior em uma. Um perfil de 821 rolagens mostra o heap plano depois das primeiras centenas (50 KB em 400 rolagens); ver [BENCHMARKS.md](BENCHMARKS.md#memória-em-uso-prolongado-etapa-9). Em Node, 200 rolagens no motor deixam a mesa, os efeitos e os temporizadores vazios, e o simulador libera todo mundo de física que cria, inclusive em falhas e abandonos (`tests/integration/performance.test.ts`). |

Além dos critérios:

- **A pré-simulação não trava a página.** Maior trecho sem devolver o controle: até 9,7 ms na máquina de referência (o trabalho total chega a 385 ms) e até 25 ms com a CPU 6× mais lenta (trabalho de 1,2 s). A mesma semente dá a mesma gravação com ou sem pausas, e uma rolagem cancelada interrompe a simulação (`tests/integration/performance.test.ts`).
- **Qualidade automática:** a regra tem testes de unidade (`tests/unit/frame-meter.test.ts`); a troca de nível, com a mesa vazia e os recursos refeitos, tem teste de navegador (`tests/e2e/performance.spec.ts`: densidade de pixels, sombras, teto de partículas e evento); e ela agiu sozinha na GPU integrada com carga pesada (17 → 31 quadros por segundo).
- **Teto de quadros** (`maxFps`): o limitador tem testes de unidade para monitores de 60, 144 e 240 Hz, e o navegador confirma a taxa medida abaixo do teto, com o mesmo resultado.
- **Física ajustável:** `setPhysics` com faixas validadas (`tests/unit/physics-config.test.ts`), efeito na rolagem seguinte e nunca no valor (integração e navegador).
- **Painéis de física e de desempenho** testados no navegador; o de desempenho mostra exatamente o que `getStats()` devolve.
- **Modo de benchmark** (`?bench=run`) e `npm run bench:browser`, com teste de navegador.
- **Validação completa** em 2026-11-24: `typecheck`, `lint`, `npm test` (33 arquivos, 921 testes), `build`, `npm run test:e2e` (64 testes, inclusive as 13 capturas de referência e o teste de 200 rolagens) e `npm run test:consumer` (pacote 0.9.0: 101 arquivos, 1.122.334 bytes).

Mudanças em relação ao plano:

- **A regra da qualidade automática mudou de percentil 95 para a taxa média da animação.** O plano dizia "quando o p95 fica acima do orçamento". A medição com carga pesada mostrou que essa regra, com o mínimo de 30 quadros que ela exigia, nunca reagia a uma animação realmente lenta (poucos quadros). Passou a ser: duas animações seguidas abaixo de 25 quadros por segundo.
- **O relógio do fatiamento é consultado a cada passo de física**, e não só entre tentativas, como o plano previa. Só entre tentativas, uma única tentativa com a mesa cheia seguraria a thread por dezenas de milissegundos.
- **Duas GPUs medidas em vez de uma.** O navegador aceita pedir a GPU integrada (`--force_low_power_gpu`): além da dedicada, entrou uma GPU real bem mais fraca. Continua sendo um computador só.
- **`physics` passou a ser validado na criação do motor.** Antes qualquer valor era aceito. É mudança de comportamento para quem passava valores fora da faixa.
- **O teto de partículas dos efeitos acompanha a qualidade do render** (60% em `medium`, 30% em `low`), também quando a qualidade é fixa. É a "redução de efeitos conforme a qualidade" da especificação.
- **API um pouco maior que a prevista:** `getPhysics()`, `longestTaskMs` (em `rollStarted` e nas estatísticas), `particleLimit`, `fps` em `qualityChanged`, e `PHYSICS_LIMITS`, `DEFAULT_PHYSICS_CONFIG` e `MAX_FPS_LIMITS` exportados.
- **Os testes de integração rodam sem fatiamento** (`tests/integration/setup.ts`). Eles avançam o motor quadro a quadro; com pausas que dependem da velocidade da máquina, um deles falhou em uma de três execuções. O fatiamento tem testes próprios.
- **O teste de 200 rolagens roda sozinho, depois dos demais** (projeto `prolongado` do Playwright). Junto com os outros, a disputa de CPU fez um teste antigo estourar o tempo.
- **Três testes de navegador antigos ficaram mais robustos**, sem mudar o que conferem: o de efeitos pelos botões do painel (pendência da Etapa 8, agora resolvida: os cliques e a leitura acontecem na mesma tarefa da página), o do painel de integração (a linha do registro pode já trazer o resultado) e o de quatro rolagens seguidas de 16 dados (limite de tempo maior).
- **Parâmetros novos no playground:** `?maxFps=`, `?bench=run`, `?benchRolls=`, `?benchCases=` e `?benchNote=`. O painel de desempenho ganhou botões para perder e restaurar o contexto.

Descobertas desta etapa:

- **A área limita antes da quantidade, e depende do tamanho do dado.** Na área de rolagem do playground em uma janela de 1280×720 (13×9 unidades), 30 d6 rolam sempre, e 30 d20 falham em 199 de 200. Os limites passaram a ser por dado pequeno e por dado grande.
- **Uma rolagem que mal cabe custa caro:** as duas de 30 dados mistos que concluíram em 13×9 levaram 8 tentativas e 1,1 s de pré-simulação; as outras oito falharam depois das 12 tentativas. A aplicação deve limitar a quantidade pela área.
- **Com GPU, mesmo integrada, a taxa de quadros não é o limite:** acima de 148 quadros por segundo com 30 dados e efeitos em Full HD. O que pesa é a transmissão do vidro na bandeja (64) e resoluções muito altas.
- **O custo de GPU dos efeitos é pequeno:** cerca de 10% dos quadros na GPU integrada com `critical` em 20 dados.
- **Sem GPU, a mesa cheia fica no limite:** 25 a 36 quadros por segundo com 20 a 30 dados em Full HD.
- **A desaceleração de CPU do DevTools pesa mais que o fator anunciado** em simulações longas (5 a 10 vezes a 4×). Serve como ordem de grandeza.
- **O heap de JS não é plano nas primeiras centenas de rolagens:** sobe cerca de 1 MB, cai 4 MB de uma vez e só então estabiliza. A explicação provável é o V8 (código otimizado acumulado e depois descartado), mas não foi verificada. O teste usa a memória fora do heap como detector preciso e dá folga ao heap.
- **Forçar a limpeza de memória do V8 pelo DevTools** (`Memory.forciblyPurgeJavaScriptMemory`) trava a página; não serve para estabilizar a medição.
- **O three recupera quase tudo sozinho na restauração do contexto**, menos o mapa de ambiente, que é desenhado na GPU. Liberar os recursos na perda evita identificadores antigos presos.
- **O painel de navegador embutido, quando oculto, limita os quadros** (já visto na Etapa 7): nele o painel de desempenho mostra "parado" e nenhuma animação medida. As medições de quadros foram feitas pelo Playwright.

## Etapa 10 — Imagens nas faces ✅

Imagens da aplicação nas faces dos dados, uma por face, configuradas no tema e entregues por URL. Decisões em [ADR 0014](adr/0014-imagens-nas-faces.md).

Decisões do responsável pelo projeto, ao aprovar a etapa: o modo é escolhido por face (a imagem no lugar do número, ou de fundo com o número por cima); as imagens ficam no tema (`ThemeConfig`), por tipo de dado e face; a aplicação entrega somente URLs, sem upload nem armazenamento no motor.

| Critério de aceite                                                         | Evidência                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tema da versão 1 continua válido; campo inválido aponta o caminho          | `tests/unit/theme.test.ts`: um tema v1 sai na versão 2 sem mais nada mudar; 13 casos de imagem inválida (URL `data:` e `javascript:`, espaço, tamanho, modo, encaixe, campo desconhecido, limites), cada um com o caminho na mensagem (`faceImages.d6.1.url: …`).                                                                                                                                                                           |
| Os dois modos em d4, d6, d10, d20 e d100                                   | `tests/visual/face-images.spec.ts`: 4 capturas de referência com d4, d6, d8, d10, d12, d20 e d100 (figuras no lugar dos números; fundos preenchendo; fundos inteiros; vidro com emissão, misturando os dois modos). Conferidas à mão. `tests/e2e/face-images.spec.ts` lê os pixels do atlas: a imagem está no centro da face em `replace` e no canto da célula em `background`.                                                             |
| URL quebrada, lenta ou sem CORS: a rolagem conclui com o número e um aviso | `tests/e2e/face-images.spec.ts`: resposta 404, arquivo que não é imagem e imagem de outra origem sem `Access-Control-Allow-Origin` (servidor de verdade em outra porta) deixam o número na face, com um aviso por URL em duas rolagens; a imagem que carrega aparece mesmo com as outras falhando. Uma imagem que não responde não segura a rolagem além da espera de 4 s e aparece depois, por `preloadTheme` e na rolagem seguinte.       |
| Memória estável; nada na GPU depois de `destroy`; contexto restaurado      | `tests/e2e/face-images.spec.ts`: um tema com imagens usa no máximo uma textura a mais que o tema padrão, as contagens não mudam em 5 rolagens seguidas, e `destroy()` zera geometrias e texturas. `memory.spec.ts`, `destroy.spec.ts` e `context-loss.spec.ts` passam sem mudança: a imagem é composta no canvas do atlas, que o three reenvia sozinho. **Ressalva:** não há um teste de perda de contexto com um tema com imagens na mesa. |
| Quadros dentro dos limites                                                 | Não medido com `bench:browser` nesta etapa: o caminho de desenho não mudou (mesma malha, mesmo material, mesmas texturas por tipo e tema). O custo novo é pintar o atlas uma vez por tipo e tema, fora dos quadros.                                                                                                                                                                                                                         |

Além dos critérios:

- **`engine.preloadTheme(id)`**, com testes de integração (`tests/integration/themes.test.ts`) e de navegador (URLs que falharam em `details.urls`; nova tentativa).
- **Cache de imagens** (`src/renderer/image-cache.ts`) com testes de unidade: carregamento único, falha avisada uma vez, nova tentativa só a pedido, tempo esgotado, capacidade e limpeza.
- **O resultado não muda com as imagens:** a mesma semente dá os mesmos valores e faces com e sem o tema (`tests/integration/themes.test.ts`).
- **Playground:** grupo "Imagens das faces" no painel de personalização, com teste de navegador.
- **Validação completa** em 2026-11-28 e 29: `typecheck`, `lint`, `npm test` (34 arquivos, 957 testes), `build`, `npm run test:e2e` (74 testes, com as 17 capturas de referência e o teste de 200 rolagens: geometrias 22 e texturas 35, como na Etapa 9. **Ressalva:** em duas execuções da suíte inteira, 2 testes falharam em cada uma, diferentes a cada vez (tempo esgotado, poucos quadros medidos, `ERR_NETWORK_CHANGED`); os arquivos afetados passam inteiros rodando em separado, com 3 processos, e o teste de 200 rolagens passou sozinho. É a instabilidade sob carga já registrada nas pendências) e `npm run test:consumer` (pacote 0.10.0: 102 arquivos, 1.137.879 bytes).

Mudanças em relação ao plano:

- **Em `replace` a chave é o texto do rótulo, não o valor.** É o que o renderer conhece, e vale igual para dados personalizados com `text` próprio. Nos dados padrão dá no mesmo.
- **`ThemeConfig.schemaVersion` aceita `1 | 2` no tipo.** Com o tipo fixo em 2, todo código de aplicação que escreve `schemaVersion: 1` deixaria de compilar, sem necessidade.
- **`blob:` é aceito nas URLs** (o plano o citava só como possibilidade): serve à pré-visualização de um arquivo local. `data:` segue recusado.
- **A aparência resolvida leva as imagens de todos os tipos de dado do tema,** e não só as do tipo do dado: `resolveAppearance` não conhece o tipo. Consequência: `prepare` baixa todas as imagens do tema na primeira rolagem.
- **Uma imagem que chega atrasada não redesenha a mesa sozinha.** Aparece na rolagem seguinte ou com `preloadTheme`, que redesenha.
- **O servidor "sem CORS" do teste é um servidor HTTP de verdade.** Uma resposta simulada pelo Playwright ganha os cabeçalhos CORS sozinha e a imagem carregava.
- **Sem medição de quadros** (ver a tabela).

Descobertas desta etapa:

- **A emissão clareia a figura.** Com `emissive.target: 'numbers'`, a figura que substitui o número recebe a cor emitida por cima da própria cor (captura `imagens-em-vidro`). É coerente com "a figura é o número", mas um tema de figuras coloridas fica melhor sem emissão.
- **O giro da figura é visível.** Uma figura com um lado "de cima" aparece de lado ou invertida conforme a simetria sorteada. Com números isso passa despercebido; com figuras, não.
- **`fit: 'contain'` em fundo ainda corta os cantos** em triângulos e pipas: a caixa de referência é o retângulo que envolve a face.
- **Uma rolagem falhou uma vez no playground,** logo depois de o servidor de desenvolvimento subir, durante a conferência manual, e o erro não foi capturado. Não se repetiu em 6 tentativas com temas sendo registrados durante a rolagem, nem nos testes. Fica como pendência.

## Etapa 11 — Sons próprios por dado ✅

Sons da aplicação nos dados, por tema: impactos leves e fortes, tombos, estabilização e lançamento, entregues por URL, com o perfil sonoro como base e reserva. Decisões em [ADR 0015](adr/0015-sons-do-tema.md).

Decisões do responsável pelo projeto, ao aprovar o plano (2026-11-28): os sons ficam no tema e chegam só por URL; "som por dado" cobre os sons físicos e o lançamento (esta etapa) e o resultado (Etapa 12). Aceitas por ele na fase de plano: `soundProfile` continua e vira a base; o som próprio vale em qualquer superfície, inclusive feltro; `data:` é recusado.

| Critério de aceite                                                                  | Evidência                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ----------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tema sem `sounds` soa exatamente como antes                                         | `tests/integration/theme-sounds.test.ts`: 12 rolagens com física real (1 a 20 dados, os seis perfis, madeira e feltro) produzem 772 sons cujo hash SHA-256 é o mesmo gerado pelo planejador da 0.10.0 (rodado de uma cópia de `HEAD` contra o novo, que deram eventos idênticos, ganhos bit a bit). `tests/unit/theme-sounds.test.ts`: `sounds: {}` e `sounds: { gain }` dão os mesmos eventos do perfil. Os testes de áudio anteriores passam sem mudar as expectativas.  |
| Grupos do tema substituem os do perfil, grupo a grupo; o que falta vem da base      | `tests/unit/theme-sounds.test.ts`: o perfil resolvido; com só `impact.heavy`, apenas os impactos fortes mudam e todo outro evento é idêntico ao do perfil; impacto, tombo e estabilização do tema com reserva no grupo do perfil; no feltro, o som do tema vale também contra a mesa e o do perfil vira o baque; `gain` só nos sons do tema; altura original nos sons do tema. Integração: o motor agenda os grupos do tema e mantém os do perfil nos dados de outro tema. |
| Determinismo do planejador com sons de tema                                         | `tests/unit/theme-sounds.test.ts`: mesma gravação e mesma semente dão os mesmos sons; outra semente, outros; a variação sorteada cabe no grupo do tema. A reserva não consulta o gerador de variações.                                                                                                                                                                                                                                                                     |
| `launch` por dado: uma vez por som distinto, com atenuação                          | `tests/unit/theme-sounds.test.ts`: três dados com dois sons distintos tocam dois lançamentos (no primeiro dado de cada), mais o chacoalhar do dado sem lançamento; com todos os dados com som próprio, o chacoalhar some e vira reserva; ganho 0,6 × n^−0,5 conferido para 1, 2 e 4 sons; o mesmo som em três dados não soma; o chacoalhar fica com o volume dos dados que ainda o usam. No navegador, três d6 com o mesmo lançamento tocam o arquivo uma vez por rolagem. |
| Falha de download ou de decodificação cai na base com um aviso, e a rolagem conclui | Unidade: 404 e arquivo corrompido tocam a reserva (grupo, ganho e altura da reserva), com um aviso por URL em duas rolagens; som de tema sem reserva é ignorado sem erro. Integração: rolagens com arquivos quebrados concluem, um aviso por URL. Navegador (`tests/e2e/theme-sounds.spec.ts`): um 404 de verdade, duas rolagens concluídas, sem aviso novo nas rolagens.                                                                                                  |
| Limite de vozes e `stopAll` continuam valendo para os sons de tema                  | Unidade: 12 sons de tema com 3 vozes nunca passam de 3 e descartam ou interrompem; `stopAll` corta os tocando e os agendados. Integração: 20 dados de tema com 6 vozes; cancelar a rolagem silencia os sons do tema.                                                                                                                                                                                                                                                       |
| `preloadTheme` informa as URLs de som que falharam                                  | Integração: URLs de som em `details.urls` e `details.sounds`, com as de imagem antes, em `details.images`; corrigidas, uma nova chamada resolve. Unidade: `loadThemeSounds` tenta de novo só as que falharam; com o áudio desligado não baixa; antes do gesto confere só o download. Navegador: `details.urls` com o arquivo 404.                                                                                                                                          |
| Validação do tema: casos inválidos apontam o caminho                                | `tests/unit/theme.test.ts`: 15 casos (`sounds` não objeto, campo desconhecido, `impact` errado, lista vazia, 5 variações, `data:`, `javascript:`, espaço, URL não texto, lançamento em lista, ganho fora de 0–2 ou em texto), cada um com o caminho (`sounds.impact.heavy[1]: …`); ida e volta de cada grupo; temas v1 e v2 saem na v3; uma biblioteca na v2 recusaria a v3 pedindo atualização.                                                                           |
| Teste de navegador com tema com sons próprios                                       | `tests/e2e/theme-sounds.spec.ts`: no Chromium, o motor baixa os sons ao registrar o tema (antes do gesto), agenda o lançamento e os impactos do tema (identificados pela duração dos arquivos), cai no perfil base no 404 e `preloadTheme` aponta a URL. Um segundo teste cobre o painel do playground.                                                                                                                                                                    |

Além dos critérios:

- **Limite de 10 segundos por som**, com aviso por URL e rampa no fim (unidade, com um arquivo de 60 s tocado a 2× durando 5 s).
- **Download só com o áudio ligado:** desligado, registrar um tema e chamar `preloadTheme` não baixam nada; ao ligar, os sons dos temas registrados são baixados (unidade e integração). Arquivos que nenhum tema usa mais são descartados, e o mesmo arquivo em dois temas é baixado uma vez.
- **O som do tema não muda valores nem trajetórias** (integração, mesma semente com e sem o tema com sons).
- **Playground:** grupo "Sons do tema" no painel de personalização: URLs por grupo, ganho, sons de exemplo (amostras do pacote trocadas de papel: sino no lançamento, metal nos impactos fortes, vidro nos leves, pedra nos tombos), "Ouvir" e "Conferir". Conferido à mão no navegador do aplicativo: depois do desbloqueio, uma rolagem tocou só os arquivos do tema.
- **Validação completa** em 2026-11-28 e 29: `typecheck`, `lint`, `npm test` (36 arquivos, 1012 testes), `build`, `npm run test:e2e` (76 testes. **Ressalva:** na execução completa, 71 passaram e 4 falharam por tempo ou por quadros sob carga, em arquivos que esta etapa não tocou além da versão do esquema: perda de contexto no meio da animação, temas com imagens sem acumular texturas (tempo esgotado), painel de desempenho (9 quadros medidos, mínimo 10) e `maxFps`; o teste de 200 rolagens não rodou porque depende do projeto principal. Rodando em separado, com 3 processos, os três arquivos passaram inteiros (16 testes), e o de 200 rolagens passou sozinho, com geometrias 22 e texturas 35, como na Etapa 10. Os 2 testes novos passaram 3 vezes seguidas em separado), `npm run test:consumer` (pacote 0.11.0: 102 arquivos, 1.149.291 bytes) e o benchmark do áudio (`tests/bench/audio-plan.test.ts`): o planejamento com sons de tema custa o mesmo que sem, e o sem ficou no medido na Etapa 6 ([BENCHMARKS.md](BENCHMARKS.md#sons-do-tema-etapa-11)).

Mudanças em relação ao plano:

- **Os sons do tema ficaram no painel de personalização**, não no de áudio: é onde o tema é editado, salvo e exportado, e o grupo segue o modelo do das imagens. O painel de áudio não mudou.
- **O "registro" dos tamanhos é o nome do grupo.** Um grupo de tema se chama `theme:` seguido das URLs, e `sampleGroupSize()` conta as URLs (os embutidos vêm da tabela do pacote, agora `BUILTIN_SAMPLE_GROUP_SIZES`). Um registro com estado tornaria o planejador dependente da ordem de registro dos temas; assim ele continua puro.
- **Cada evento de tema leva a sua reserva** (`SoundEvent.fallback`), calculada pelo planejador. O reprodutor não conhece perfis, e a reserva tinha de vir de quem conhece.
- **`gain` vale só para os sons do tema** e os sons do tema tocam na altura original. O contrato não dizia; a alternativa (multiplicar também os do perfil) mudaria os sons que o tema não definiu, contra "o que falta vem da base".
- **O chacoalhar padrão continua** para os dados sem lançamento próprio e só some quando todos têm o seu. O plano não dizia o que acontecia com ele.
- **Os sons são baixados ao registrar o tema**, não na primeira rolagem (com o áudio ligado), para que a primeira rolagem com o tema não soe com a reserva.
- **`preloadTheme` com o áudio desligado não confere os sons**, para respeitar "download só com o áudio ligado"; antes do gesto, confere só o download.
- **Esquema de tema na versão 3**, pela regra da Etapa 10. Consequência: um tema salvo pela 0.11.0 não abre na 0.10.0 mesmo sem sons.
- **Nova tentativa avisa de novo.** Uma URL que falha é avisada uma vez; `preloadTheme` tenta de novo, e se falhar de novo avisa de novo, como o cache de imagens.
- **API interna renomeada:** `SAMPLE_GROUPS` e `SAMPLE_GROUP_SIZES` passaram a `BUILTIN_…`, e `RollSoundDie.profile` é um perfil resolvido. Nada disso está na API pública.

Descobertas desta etapa:

- **O lançamento da rolagem que libera o áudio pode ficar de fora.** No playground, a primeira rolagem depois do desbloqueio perdeu o som de lançamento (`skipped: 1`): o banco demorou mais que os 40 ms de tolerância. É o comportamento da Etapa 6, mais perceptível com um lançamento próprio que é o único som do instante zero.
- **No navegador, a decodificação muda pouco a duração.** O teste identifica os sons do tema pela duração do arquivo decodificado na mesma taxa do contexto, com tolerância de 5 ms.
- **O 404 de um som aparece duas vezes no console do navegador:** o aviso do motor e a linha de rede do próprio Chromium. Os testes filtram a linha de rede, como já faziam com as imagens.

## Etapa 12 — Som no resultado (planejada)

Aprovada em plano em 2026-11-28, junto com as Etapas 10 e 11; não começou. Versão 0.12.0, tamanho pequeno a médio.

- Contrato, dentro de `sounds`: `result?: { [tipo]: { [valor]: url } }`, com `'*'` para qualquer valor; no d100, o total.
- Novo tipo de som `result` no planejador, no instante em que o dado para (o valor é conhecido antes da animação). O mesmo som em vários dados quase juntos vira uma voz só; vozes de resultado não são cortadas pelo limite de vozes.
- Evidência esperada: unidade do planejador (valor, `'*'`, d100, repetição), prioridade no reprodutor, e uma rolagem com valor forçado no navegador.

## Painéis do playground

| Painel         | Etapa     | Situação                                                                                                                                                                                               |
| -------------- | --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Rolagem        | 2–4       | Pronto: tipo, quantidade e valores predeterminados por dado.                                                                                                                                           |
| Personalização | 5, 10, 11 | Pronto: edição ao vivo, salvar no navegador, exportar e importar; imagens por face, com figuras de exemplo e conferência das URLs; sons do tema, com exemplos, "Ouvir" e conferência.                  |
| Áudio          | 6         | Pronto: liga e desliga, volume, superfície, impactos de teste por perfil, sons especiais e vozes medidas.                                                                                              |
| Efeitos        | 7         | Pronto: nível, intensidade, cor, duração, disparo por efeito, regras de exemplo e estatísticas medidas.                                                                                                |
| Integração     | 8         | Pronto: servidor simulado com latência, repetição, ordem inversa, cancelamentos, limpeza e mensagem inválida; registro e contadores.                                                                   |
| Desempenho     | 9         | Pronto: última rolagem (pré-simulação, maior trecho, tentativas, colisões, duração, recuperados), quadros (taxa, intervalo e CPU por quadro), cena e memória, qualidade, contexto gráfico e benchmark. |
| Física         | 9         | Pronto: 12 parâmetros ajustáveis com o motor em uso e restauração dos padrões.                                                                                                                         |

## Pendências conhecidas

Itens observados no caminho que não pertencem a uma etapa específica ou que precisam ser lembrados:

- **Sem integração contínua.** Os testes rodam só localmente. Um workflow no GitHub que rode tipos, lint e testes a cada push não está no plano e depende de decisão.
- **Capturas visuais por sistema operacional.** Só há referências para Windows, geradas com WebGL por software. Em outro sistema, a primeira execução de `tests/visual` precisa de `--update-snapshots` e de conferência das imagens.
- **Sons do tema:** o limite de 10 s vale para o que toca, não para o que é decodificado; registrar um tema com sons baixa os arquivos mesmo sem rolar o tema; o lançamento da rolagem que libera o áudio pode ficar de fora; a qualidade dos sons da aplicação não é testável ([ADR 0015](adr/0015-sons-do-tema.md)).
- **Imagens nas faces:** o giro da figura visto pela câmera é arbitrário; a emissão nos números clareia a figura; não há teste de perda de contexto com imagens na mesa; os quadros não foram medidos de novo ([ADR 0014](adr/0014-imagens-nas-faces.md)).
- **Uma rolagem falhou uma vez no playground** logo depois de o servidor de desenvolvimento subir (Etapa 10), sem o erro capturado e sem se repetir.
- **Vidro e cristal na bandeja** ficam escuros sobre o feltro escuro: a transmissão mostra o que está atrás ([ADR 0009](adr/0009-temas-e-materiais.md)).
- **Capacidade.** Abaixo de 4 unidades² por dado pequeno ou de 10 por dado grande há esperas longas e, perto de 4 por dado grande, falhas explícitas ([BENCHMARKS.md](BENCHMARKS.md#limites)). O motor não recusa o pedido de antemão: tenta, e falha depois de gastar as tentativas.
- **Lançamento dirigido visível** em dados sem simetria com faces raras ([ADR 0008](adr/0008-recuperacao-e-lancamento-dirigido.md)).
- **Custo do aquecimento** da física na criação do motor não foi medido separadamente.
- **Um corte de dados nas bordas** foi visto uma vez durante o desenvolvimento, enquanto o servidor de desenvolvimento recarregava dependências, e não foi reproduzido. Uma corrida possível (redimensionar o elemento e rolar no mesmo instante) foi fechada; a causa não foi confirmada.
- **Qualidade sonora** não é verificável por teste: os testes conferem o que toca, quando e com que ganho, não se soa bem. Precisa de escuta humana em alto-falantes e fones.
- **Muitos dados, muitos sons descartados.** Com 20 ou mais dados, o limite de 16 vozes deixa de fora a maioria dos impactos fracos ([BENCHMARKS.md](BENCHMARKS.md#áudio-etapa-6)). `maxVoices` vai até 64.
- **Uma superfície por motor.** O som de todos os dados usa a mesma superfície (`wood` ou `felt`), não o que está sob cada dado.
- **Falhas intermitentes no `npm run test:e2e`.** Duas execuções completas pararam com páginas em "iniciando…" durante a Etapa 6; as quatro seguintes passaram. A causa não foi identificada.
- **Aparência dos efeitos** verificada só em capturas com WebGL por software; falta olhar em um navegador com GPU. Não há teste automático para "parece bom".
- **Medições em um único computador.** Todos os números de `BENCHMARKS.md` vêm da mesma máquina (duas GPUs, WebGL por software e CPU desacelerada). Os limites são provisórios até a bateria rodar em outro computador: `npm run dev` e abrir `http://localhost:5173/?bench=run`. Faltam também celulares, Firefox e Safari.
- **O teste de consumo precisa de rede** na primeira execução (ou com o cache do npm vazio): ele instala as dependências dos exemplos do registro.
- **A fila atrasa rolagens locais seguidas.** Com o padrão, a segunda rolagem começa pelo menos 1,5 s depois de a primeira concluir. É o comportamento decidido; uma aplicação que prefira o antigo usa `concurrency: 'replace'`.
- **Espera em mesas cheias.** O fatiamento impede que a página trave, mas não reduz o trabalho: 30 dados esperam cerca de 0,1 s na máquina de referência e mais de 1 s com a CPU 6× mais lenta.
- **A qualidade automática só desce.** Um engasgo longo (duas rolagens seguidas com a máquina ocupada) rebaixa o nível até o motor ser recriado. O antisserrilhado, decidido na criação do contexto, não acompanha o nível.
- **Sem contexto gráfico, não há imagem.** O motor segue entregando resultados e avisa por evento; se o navegador não devolver o contexto, mostrar os valores de outra forma é da aplicação.
- **A suíte de navegador sobrecarrega a CPU.** São 8 processos com WebGL por software; sob essa carga, um teste leva de duas a três vezes o tempo que leva sozinho. O teste de 200 rolagens roda em separado por isso, e leva cerca de 4 minutos.
- **O heap de JS oscila no início de uma sessão longa** (cerca de 1 MB para cima, depois 4 MB para baixo); a causa provável é o V8, e não foi verificada ([BENCHMARKS.md](BENCHMARKS.md#memória-em-uso-prolongado-etapa-9)).
- **Trajetórias iguais entre clientes** não existem: exigiriam a mesma área, o mesmo tema ou material, o mesmo `diceSizePx` e condições iniciais independentes de plataforma ([ADR 0012](adr/0012-mensagens-remotas-e-fila.md)).

## Decisões pendentes

Nenhuma decisão bloqueia o que está feito. Ficam para o responsável pelo projeto, sem etapa planejada:

| Decisão                                                                                   |
| ----------------------------------------------------------------------------------------- |
| Rodar o benchmark em um segundo computador e confirmar ou ajustar os limites provisórios. |
| Lançar a 1.0.0 (congela a API pública) ou seguir em `0.x`.                                |
| Integração contínua no GitHub (tipos, lint e testes a cada push).                         |
| Recusar de antemão um pedido que não cabe na área, em vez de tentar e falhar.             |

Decididas:

- Sons do tema: no tema, só por URL, perfil como base grupo a grupo, valem no feltro, `data:` recusado, lançamento uma vez por som; esquema de tema na versão 3 ([ADR 0015](adr/0015-sons-do-tema.md)).
- Imagens nas faces: modo por face, no tema, só por URL; esquema de tema na versão 2 ([ADR 0014](adr/0014-imagens-nas-faces.md)).

- Desempenho: pré-simulação na thread principal, fatiada, sem Web Worker; a rolagem conclui sem contexto gráfico; física ajustável por `setPhysics`; limites provisórios medidos em um computador ([ADR 0013](adr/0013-desempenho-e-contexto-grafico.md)).
- Multiplayer: fila por padrão com resultado à vista um tempo mínimo (`replace` como opção), `visibility` só repassada e trajetórias iguais entre clientes adiadas ([ADR 0012](adr/0012-mensagens-remotas-e-fila.md)).
- Efeitos: gatilhos no pedido com condição por dados, `ThemeConfig.effects` com efeito, nível padrão `auto` (segue `prefers-reduced-motion`) e presets em JSON sobre os efeitos internos ([ADR 0011](adr/0011-efeitos-visuais.md)).
- Áudio: amostras CC0 da Kenney em arquivos separados com síntese de reserva, ligado por padrão (volume 0,8), desbloqueio automático no primeiro gesto, madeira no overlay e feltro na bandeja ([ADR 0010](adr/0010-audio.md)).
- Temas e materiais: aparência padrão marfim, fonte OFL incluída, texturas procedurais, efeito físico moderado e tema desconhecido com o padrão ([ADR 0009](adr/0009-temas-e-materiais.md)).
- Recuperação por empurrão dentro da simulação e lançamento dirigido para dados sem simetria ([ADR 0008](adr/0008-recuperacao-e-lancamento-dirigido.md)).
- Build determinístico do Rapier ([ADR 0006](adr/0006-rapier-deterministico.md)).
- A face `0` do d10 rolado sozinho vale **10** (2026-11-24). A face continua mostrando "0"; o valor registrado é 10.

A pré-simulação segue na thread principal, fatiada. Com a CPU desacelerada 6×, o maior trecho ficou em 25 ms; um Web Worker fica como opção se um computador mais fraco mostrar trechos longos.
