# ADR 0014 — Imagens nas faces

- **Estado:** aceita (2026-11-28)

## Contexto

A especificação pede "numeração ou símbolos configuráveis". Até a Etapa 9 isso existia só como texto: os rótulos de um dado personalizado e a fonte do tema. A Etapa 10 acrescenta imagens escolhidas pela aplicação, uma por face.

O [ADR 0009](0009-temas-e-materiais.md) tinha recusado texturas em arquivo porque exigiriam carregar arquivos de uma URL configurável. A recusa valia para texturas do próprio pacote; aqui as imagens são da aplicação, e carregá-las de uma URL é o próprio pedido. Três regras do projeto continuam valendo: a aparência nunca participa do resultado, uma falha de aparência nunca derruba uma rolagem, e o motor não tem servidor nem armazenamento.

## Decisões

Decididas pelo responsável pelo projeto ao aprovar a etapa: o modo (no lugar do número ou como fundo) é escolhido por face; as imagens ficam no tema; a aplicação entrega só URLs.

**As imagens ficam no tema.** `ThemeConfig.faceImages` é um mapa por tipo de dado e por chave, com `{ url, mode?, fit? }`. O tema continua sendo JSON puro: pode ser salvo, exportado e trocado entre jogadores. Nada muda no pedido de rolagem nem nas mensagens remotas, que seguem levando só o `id` do tema. Para dar imagens a um único dado, a aplicação registra um tema para ele.

**Dois modos, com chaves diferentes.** Em `replace` (padrão) a chave é o **texto do rótulo**, e a imagem entra na posição, no ângulo e no tamanho do rótulo. Em `background` a chave é o **`id` da face**, e a imagem cobre a face, recortada pelo contorno dela, com os rótulos por cima. Nos dados padrão as duas chaves coincidem, menos no d4: lá cada número aparece em três faces, e a regra do rótulo faz a figura do "4" aparecer nos três cantos onde o 4 é lido, sem regra especial. Vale também para dados personalizados com vários rótulos por face.

**Esquema de tema na versão 2.** A versão 2 só acrescenta `faceImages`; a migração da 1 troca o número da versão. A versão sobe para que uma biblioteca antiga recuse o tema dizendo que precisa ser atualizada, em vez de apontar um campo desconhecido. O tipo `ThemeConfig` aceita `schemaVersion: 1 | 2` na entrada, para não quebrar o código das aplicações; `parseTheme` devolve sempre 2.

**Só URLs, validadas no tema.** `http(s)`, `blob:` ou relativa, até 2048 caracteres, sem espaços. `data:` é recusado: incharia o tema e a chave do cache de recursos. `blob:` é aceito porque custa pouco e serve à pré-visualização de um arquivo escolhido pelo usuário, mas só vale na página que o criou.

**A imagem é composta no atlas que já existe.** O renderer desenha a imagem na célula da face, no mesmo canvas dos números. Não há textura nova na GPU: um tema com imagens custa o mesmo que um sem. De quebra, a restauração do contexto gráfico e o `destroy()` não precisaram mudar, porque o canvas continua na memória. As imagens são reduzidas a 512 px de lado ao carregar (o dobro da célula) e ficam em um cache de até 96, por URL.

**Imagem pedida com CORS.** O carregamento usa `crossOrigin = 'anonymous'`. Sem os cabeçalhos, o navegador recusa a imagem, e o motor trata como falha. A alternativa (carregar sem CORS) deixaria o canvas do atlas "contaminado", e o envio à GPU falharia para o dado inteiro.

**Falha de imagem nunca derruba a rolagem.** Uma imagem que não carrega (rede, formato, CORS, tempo) deixa a face com o número e gera um aviso por URL no console. A preparação da rolagem espera pelas imagens no máximo 4 segundos; uma imagem mais lenta entra quando chegar, na rolagem seguinte. As imagens já carregadas fazem parte da chave do cache de recursos, para que um atlas pintado sem uma imagem não seja reaproveitado depois que ela chega.

**`engine.preloadTheme(id)` para quem quer certeza.** Carrega as imagens do tema, redesenha os dados que estão na mesa e rejeita com `ASSET_LOAD_FAILED` (as URLs em `details.urls`) se alguma falhar. Serve para a primeira rolagem já sair com as imagens e para conferir uma URL que o usuário informou.

**A figura conta como número; o fundo, como corpo.** A forma da imagem em `replace` (o alfa dela) entra na máscara dos números: não fica metálica nem transparente e recebe a emissão quando o alvo são os números. O fundo segue a opacidade e o material do corpo.

## Consequências

- Um tema salvo com imagens não carrega em uma versão anterior à 0.10.0.
- A aplicação hospeda as imagens e responde pelo conteúdo, pelos direitos e pelos cabeçalhos CORS. O motor não faz upload nem moderação.
- Em multiplayer, cada cliente baixa as imagens pela URL do tema. Uma URL `blob:` ou relativa a outra página não funciona nos outros clientes: eles veem os números.
- **Limitação:** o giro da imagem no plano da face, visto pela câmera, é arbitrário, como o dos números. A face sorteada fica para cima; a figura pode aparecer de lado ou de cabeça para baixo. Deixá-la em pé exigiria mudar a escolha da simetria ([ADR 0004](0004-reorientacao-por-simetria.md)).
- **Limitação:** faces triangulares e em pipa cortam um fundo retangular. `fit: 'contain'` mostra a imagem inteira dentro da caixa que envolve a face, o que ainda corta os cantos em um triângulo.
- **Limitação:** com emissão nos números, a cor emitida soma-se à da figura e a clareia. Um tema com figuras coloridas fica melhor sem emissão, ou com a emissão no corpo.
- **Limitação:** `prepare` carrega as imagens de todos os tipos de dado do tema, não só as dos dados da rolagem.
- **Alternativa não adotada:** imagens no pedido de rolagem (`DieSpec`). Daria imagens por dado sem registrar um tema, mas elas trafegariam em toda mensagem remota e fragmentariam o cache de recursos (um atlas de até 1280² por dado).
- **Alternativa não adotada:** aceitar `Blob`, `File` ou `ImageBitmap`. O tema deixaria de ser JSON, e a chave do cache não teria como distinguir duas imagens.
- **Alternativa não adotada:** uma textura por imagem, com vários materiais por malha. Multiplicaria as chamadas de desenho e as texturas na GPU sem ganho visível no tamanho em que um dado aparece.
