# ADR 0015 — Sons do tema

- **Estado:** aceita (2026-11-28)

## Contexto

Até a Etapa 10, o som de um dado vinha só do perfil sonoro: um dos seis materiais, escolhido por `ThemeConfig.soundProfile` ou pelo material do tema ([ADR 0010](0010-audio.md)). A aplicação podia registrar sons especiais (`registerSound`) e tocá-los quando quisesse, mas não podia trocar o som que os dados fazem ao bater, rolar e parar. A Etapa 11 deixa o tema trazer sons próprios. A Etapa 12 acrescentará um som no resultado e fica fora daqui.

Três regras do projeto continuam valendo: o áudio nunca muda um resultado nem derruba uma rolagem; o planejamento dos sons é puro e determinístico pela semente; o motor não tem servidor nem armazenamento. Duas condições técnicas vêm de antes: os sons são planejados da gravação inteira antes de tocar, e o `AudioContext` só existe com o áudio ligado e depois de um gesto do usuário. As fronteiras entre módulos também valem: `audio` só importa `core`, e `customization` não importa `audio`.

## Decisões

Decididas pelo responsável pelo projeto ao aprovar o plano: os sons chegam só por URL, dentro do tema, como as imagens da Etapa 10; "som por dado" cobre trocar os sons físicos e um som no lançamento (esta etapa) e um som no resultado (Etapa 12). Aceitas por ele na fase de plano: `soundProfile` continua existindo e vira a base; o som próprio vale em qualquer superfície, inclusive feltro; `data:` é recusado.

**Os sons ficam no tema, por grupo.** `ThemeConfig.sounds = { impact?: { light?, heavy? }, roll?, settle?, launch?, gain? }`. Cada grupo é uma lista de 1 a 4 URLs, variações sorteadas a cada uso; o lançamento é uma URL só. Os grupos são os mesmos tipos de som que o planejador já distinguia (impacto fraco e forte, tombo, estabilização, lançamento), e não um mapa livre de nomes: o que o motor sabe tocar continua sendo o que ele sabe reconhecer na gravação. O tema segue JSON puro, e as mensagens remotas seguem levando só o `id` do tema.

**O perfil é a base, grupo a grupo.** Cada grupo que o tema não define vem do perfil do dado (`soundProfile` ou o do material). Um tema pode trocar só os impactos fortes e manter o resto da madeira. O perfil também é a reserva de cada som do tema que não carregou. A alternativa (o tema define tudo ou nada) obrigaria a aplicação a fornecer cinco grupos para mudar um.

**Um tema sem `sounds` soa exatamente como antes.** O planejador consome um perfil resolvido (`resolveSoundProfile(base, sounds)`) e, para um tema sem sons, produz os mesmos eventos, com os mesmos ganhos bit a bit: a ordem das multiplicações e a ordem em que o gerador de variações é consultado não mudaram. Um teste compara um hash dos 772 sons de 12 rolagens reais com a referência gerada pelo planejador da 0.10.0.

**Os sons do tema valem em qualquer superfície.** No feltro, o contato do perfil com a mesa vira o baque abafado, como antes; o contato com som do tema toca o som do tema. Quem escolhe um som próprio quer ouvi-lo.

**Altura original e ganho do tema.** Os sons do tema não recebem o ajuste de altura do perfil (o cristal toca as amostras de vidro 30% mais rápido; um som da aplicação não deve ser alterado assim) nem o ganho de equilíbrio do perfil. Recebem a mesma variação aleatória de ±0,8 semitom e ±1,5 dB, a curva de intensidade e as atenuações de sempre, e o ganho `sounds.gain` (de 0 a 2, padrão 1). `gain` não muda os sons que vêm do perfil.

**Lançamento por dado, uma vez por som.** Cada som de lançamento distinto toca uma vez por rolagem, no instante zero, ligado ao primeiro dado que o usa, mesmo que vários dados o usem. Vários sons de lançamento juntos são atenuados: ganho 0,6 × n^−0,5 × `gain`, com n contando também o chacoalhar padrão quando ele toca. O chacoalhar continua para os dados sem lançamento próprio, com o volume da quantidade deles, e só some quando todos os dados têm o seu. Um lançamento próprio que falhe fica mudo quando o chacoalhar toca, e cai no chacoalhar quando ele não toca.

**O nome do grupo carrega as URLs.** `SampleGroup` deixou de ser uma união fechada: é um grupo embutido ou um grupo de tema, `theme:` seguido das URLs separadas por espaço (que uma URL válida no tema não tem). O tamanho de um grupo vem de `sampleGroupSize()`, que consulta a tabela dos arquivos do pacote para os embutidos e conta as URLs para os de tema. Assim o planejador continua uma função pura, sem registro com estado para consultar, e dois temas com as mesmas URLs dividem o grupo. Cada evento de tema leva a sua reserva (`fallback`: grupo, variação, ganho e altura do perfil base), calculada sem consultar o gerador de variações, para que a reserva não mude a sequência dos outros sons.

**Esquema de tema na versão 3.** A versão 3 só acrescenta `sounds`; a migração da 2 troca o número da versão. Segue a regra adotada na Etapa 10 ([ADR 0014](0014-imagens-nas-faces.md)): uma biblioteca antiga recusa o tema dizendo que precisa ser atualizada, em vez de apontar um campo desconhecido. O tipo aceita `schemaVersion: 1 | 2 | 3` na entrada; `parseTheme` devolve sempre 3. A alternativa (`sounds` dentro da versão 2) manteria compatíveis com a 0.10.0 os temas salvos sem sons, mas uma 0.10.0 que recebesse um tema com sons diria "sounds: campo desconhecido", sem indicar a causa.

**Só URLs, com a validação das imagens.** `http(s)`, `blob:` ou relativa, até 2048 caracteres, sem espaços; `data:` recusado. Campo desconhecido e lista fora de 1 a 4 são erros com o caminho na mensagem (`sounds.impact.heavy[1]: …`).

**Download só com o áudio ligado, ao registrar o tema.** Com o áudio ligado, `registerTheme` já baixa os arquivos (baixar não exige gesto); a decodificação acontece no desbloqueio, junto com o banco do pacote, ou logo que o arquivo chega, se o contexto já existir. Os arquivos já baixados no desbloqueio são esperados pelo banco, para que a rolagem que libera o áudio já ouça o tema; os que ainda estão baixando entram quando chegarem, e até lá toca a reserva. Com o áudio desligado nada é baixado; ao ligar, o motor baixa os sons de todos os temas registrados. Cada arquivo é guardado uma vez por URL, e os que nenhum tema registrado usa mais são descartados. Baixar ao registrar, e não na primeira rolagem, evita que a primeira rolagem com o tema soe com a reserva.

**Falha nunca derruba a rolagem.** Um arquivo que não baixa ou não decodifica toca a reserva do perfil base e gera um aviso no console por URL. Só um pedido explícito (`preloadTheme`) tenta de novo, como no cache de imagens; a nova tentativa que falha avisa de novo.

**Limite de 10 segundos por som.** Um som mais longo toca só os primeiros 10 segundos, com uma rampa de 50 ms no fim, e gera um aviso por URL. O limite vale no reprodutor para qualquer som, inclusive os registrados com `registerSound`, e mantém uma voz de impacto de virar música de fundo. O arquivo é decodificado inteiro mesmo assim: o limite protege as vozes, não a memória.

**`preloadTheme` inclui os sons.** Imagens e sons carregam em paralelo; a rejeição `ASSET_LOAD_FAILED` lista em `details.urls` todas as URLs que falharam, imagens primeiro, e separa `details.images` e `details.sounds`. Com o áudio desligado os sons não são conferidos (seria baixar com o áudio desligado). Antes do primeiro gesto só o download é conferido, porque decodificar exige o contexto.

**O playground toca as URLs como sons especiais.** O botão "Ouvir" do painel registra cada URL com `registerSound` e a toca. Não foi preciso API nova no `engine.audio` para ouvir os sons de um tema.

## Consequências

- Um tema salvo pela 0.11.0 não carrega em um 3dados anterior, mesmo sem `sounds`. Em multiplayer, todos os clientes precisam ser atualizados juntos.
- A aplicação hospeda os sons e responde pelo conteúdo, pelos direitos e pelos cabeçalhos CORS. O motor não faz upload, conversão nem moderação.
- Em multiplayer, cada cliente baixa os sons pela URL do tema; com o áudio desligado, não baixa.
- Registrar um tema com sons baixa os arquivos mesmo que o tema nunca seja usado. É o preço de a primeira rolagem já soar certo.
- **Limitação:** o limite de 10 segundos não impede decodificar um arquivo enorme; um arquivo de minutos ocupa memória até o tema sair.
- **Limitação:** a qualidade dos sons da aplicação não é verificável por teste: os testes conferem qual arquivo toca, quando, com que ganho e o que acontece quando falha. Um som com silêncio no começo soa atrasado em relação à imagem.
- **Limitação:** o lançamento próprio toca no instante zero, como o chacoalhar; não há um instante de saída por dado.
- **Alternativa não adotada:** sons no pedido de rolagem (`DieSpec`). Daria som por dado sem registrar um tema, mas as URLs trafegariam em toda mensagem remota.
- **Alternativa não adotada:** aceitar `ArrayBuffer`, `Blob` ou `AudioBuffer`. O tema deixaria de ser JSON.
- **Alternativa não adotada:** um registro de grupos com estado, consultado pelo planejador. O planejador deixaria de ser puro, e o mesmo evento dependeria da ordem em que os temas foram registrados.
