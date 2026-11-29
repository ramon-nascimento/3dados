# 3dados

Motor de rolagem de dados 3D para Virtual Tabletops (VTT) de RPG: física convincente, dados personalizáveis, áudio contextual, efeitos visuais e uma API preparada para multiplayer, sem depender de nenhum framework de interface.

> **Estado: Etapa 11 concluída (0.11.0).** O motor rola **d4, d6, d8, d10, d12, d20, d100** e dados personalizados em um overlay transparente ou em uma bandeja, nos modos autônomo e controlado, com verificação do valor exibido, recuperação de rolagens densas, temas com seis materiais (plástico, madeira, pedra, metal, vidro e cristal) e imagens da aplicação nas faces, áudio contextual (lançamento, impactos, tombos e estabilização, por material e superfície, com sons próprios do tema por URL) e efeitos visuais (brilhos, auras, rastros, explosões, elementais, destaque, crítico e falha) disparados por condições que a aplicação declara, com níveis de acessibilidade. Rolagens simultâneas entram numa fila, e mensagens de um servidor multiplayer (repetidas, atrasadas, fora de ordem ou canceladas antes do pedido) são tratadas pelo motor. A pré-simulação não trava a página, a qualidade gráfica se ajusta aos quadros medidos, a perda do contexto gráfico é tratada, e os limites de uso foram medidos em hardware identificado ([docs/BENCHMARKS.md](docs/BENCHMARKS.md)). O andamento está em [docs/DEVELOPMENT_PLAN.md](docs/DEVELOPMENT_PLAN.md).

## Princípios

- **O resultado é decidido antes da animação.** A física define a trajetória, nunca o valor. No modo controlado o valor vem da aplicação (por exemplo, o servidor do VTT); no modo autônomo vem de um RNG criptográfico interno.
- **O que se vê é o que foi registrado.** Uma rolagem só é concluída depois de verificar que a face exibida corresponde ao valor oficial. Divergência gera falha explícita.
- **Sem regras de RPG no motor.** Críticos, vantagem, Esperança/Medo e empates são interpretados pela aplicação; o motor só entrega dados, valores e etiquetas.
- **Biblioteca primeiro.** O playground consome apenas a API pública.

## Uso

```ts
import { DiceEngine } from '3dados';

const engine = await DiceEngine.create(document.querySelector('#dice'), {
  // Onde a aplicação serve assets/sounds/ do pacote. Sem isso, os sons são sintetizados.
  audio: { baseUrl: '/3dados/sounds/' },
});

// Modo autônomo: o motor sorteia.
const outcome = await engine.roll({ dice: [{ type: 'd20' }, { type: 'd6', count: 2 }] }).result;

// Modo controlado: exibe os valores recebidos de fora.
engine.roll({ dice: [{ type: 'd100', values: [57] }] });

// Temas: aparência por dado; nunca mudam o valor.
engine.registerTheme({
  schemaVersion: 1,
  id: 'safira',
  name: 'Safira',
  material: 'glass',
  colors: { primary: '#1f4e8c', secondary: '#163a69', numbers: '#f2f6ff' },
});
engine.roll({ dice: [{ type: 'd20', theme: 'safira' }] });
```

Em multiplayer, o servidor decide os valores e cada cliente repassa as mensagens ao motor:

```ts
socket.on('dice', (message) => engine.remote.receive(message));
```

Detalhes em [docs/INTEGRATION_GUIDE.md](docs/INTEGRATION_GUIDE.md). Projetos completos em [examples/](examples/).

## Requisitos

- Node.js ≥ 22.12 e npm.
- Navegador com WebGL 2 e WebAssembly.

## Comandos

| Comando                           | O que faz                                                                |
| --------------------------------- | ------------------------------------------------------------------------ |
| `npm install`                     | Instala as dependências.                                                 |
| `npm run dev`                     | Abre o playground em `http://localhost:5173`.                            |
| `npm run typecheck`               | Checagem de tipos.                                                       |
| `npm run lint`                    | ESLint (inclui fronteiras entre módulos) e Prettier.                     |
| `npm test`                        | Testes unitários e de integração (Vitest).                               |
| `npm run test:e2e`                | Testes no navegador (Playwright), inclusive as capturas.                 |
| `npm run build`                   | Gera `dist/` (ESM + declarações de tipos).                               |
| `npm run bench`                   | Medições da pré-simulação, do áudio e dos efeitos (fora do `npm test`).  |
| `npm run bench:browser`           | Benchmark do playground no navegador, com o ambiente identificado.       |
| `npm run test:consumer`           | Empacota a biblioteca, instala nos exemplos fora do repositório e testa. |
| `npx playwright install chromium` | Baixa o navegador de teste (uma vez por máquina).                        |

## Estrutura

```
src/            biblioteca (único ponto de entrada: src/index.ts)
  core/           tipos, eventos, erros, RNG — sem three, Rapier ou DOM
  physics/        pré-simulação (Rapier)
  renderer/       cena e reprodução (Three.js)
  customization/  temas
  audio/          sons
  effects/        efeitos visuais
  integration/    fachada DiceEngine, fila e mensagens externas
playground/     aplicação de demonstração
examples/       projetos mínimos de integração (JavaScript e TypeScript)
tests/          unit · integration · e2e · visual · consumer
docs/           arquitetura, API, plano, guia de integração, ADRs
assets/         assets de terceiros (fonte, sons) e seus créditos
```

## Documentação

Para continuar o desenvolvimento, comece por [docs/DEVELOPMENT_PLAN.md](docs/DEVELOPMENT_PLAN.md): ele diz em que etapa o projeto está, o que fazer a seguir e como conduzir o trabalho.

- [Especificação original](docs/PROJECT_BRIEF.md)
- [Arquitetura](docs/ARCHITECTURE.md)
- [API](docs/API.md)
- [Plano de desenvolvimento](docs/DEVELOPMENT_PLAN.md)
- [Guia de integração](docs/INTEGRATION_GUIDE.md)
- [Medições](docs/BENCHMARKS.md)
- [Decisões de arquitetura (ADRs)](docs/adr/)
- [Histórico de mudanças](CHANGELOG.md)

## Licença

[MIT](LICENSE). Assets de terceiros seguem a política de [assets/CREDITS.md](assets/CREDITS.md).

As referências de experiência (WorldCraft, Dice So Nice! e similares) orientam apenas funcionalidades. Nenhum código, modelo, textura ou som desses projetos é usado ou consultado.
