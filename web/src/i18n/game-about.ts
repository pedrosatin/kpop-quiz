import type { Locale } from "../lib/quiz-types";


export type GameAboutKey = "grid" | "connections" | "nameGuess" | "wordSearch" | "mapPilot" | "timeline" | "code" | "crossword" | "strands";

export interface GameAboutFaq {
  question: string;
  answer: string;
}

export interface GameAboutCopy {
  howToPlayHeading: string;
  dataSourcesHeading: string;
  faqHeading: string;
  howToPlay: string[];
  dataSourcesSummary: string;
  dataSources: string[];
  faq: GameAboutFaq[];
}

export interface GameAboutMessages {
  dataSourcesDetailsLabel: string;
  games: Record<GameAboutKey, GameAboutCopy>;
}

const PT_FREE =
  "Sim. Todos os jogos do K-pop Quiz são gratuitos e rodam no navegador, no celular ou no computador, sem instalar nada.";
const PT_ACCOUNT =
  "Não. O site não tem cadastro nem login. A sequência de dias e as estatísticas ficam guardadas no próprio navegador. Para levar esses números a outro aparelho, use as opções de exportar e importar na janela de estatísticas.";
const ptLanguages = (enPath: string) =>
  `Em português e em inglês. O link English no topo da página abre a versão em inglês, em kpopquiz.online${enPath}, com o mesmo desafio do dia.`;

const EN_FREE =
  "Yes. Every game on K-pop Quiz is free and runs in the browser on a phone or a computer. There is nothing to install.";
const EN_ACCOUNT =
  "No. There is no sign-up and no login. Your streak and stats are saved in your browser. To move them to another device, use export and import in the stats window.";
const enLanguages = (ptPath: string) =>
  `English and Brazilian Portuguese. The Português link at the top of the page opens the Portuguese version at kpopquiz.online${ptPath}, with the same daily puzzle.`;

export const gameAbout: Record<Locale, GameAboutMessages> = {
  "pt-BR": {
    dataSourcesDetailsLabel: "Para curiosos",
    games: {
      grid: {
        howToPlayHeading: "Como jogar a Grade de grupos de K-pop",
        dataSourcesHeading: "De onde vêm os dados da Grade de grupos de K-pop",
        faqHeading: "Perguntas sobre a Grade de grupos de K-pop",
        howToPlay: [
          "A grade tem 3 linhas e 3 colunas. Cada linha e cada coluna traz um critério sobre grupos de K-pop, como a agência, a década de formação ou o número de integrantes. Em cada uma das 9 casas, o grupo escolhido precisa atender ao critério da linha e ao da coluna.",
          "São 9 palpites para as 9 casas, e um palpite errado também conta. Cada grupo vale para uma casa só. Quando um nome serve em mais de um cruzamento, guarde-o para a casa com menos opções. A busca lista apenas os grupos do catálogo do jogo, então a grafia ou a romanização do nome não atrapalha.",
          "No fim, a tela de respostas mostra os grupos aceitos em cada casa e a fonte de cada critério.",
        ],
        dataSourcesSummary:
          "Cada resposta vem da Wikipédia e do Wikidata, e toda casa da grade tem pelo menos uma resposta certa.",
        dataSources: [
          "Os critérios saem da data de formação, da gravadora e da lista de integrantes de cada grupo. A contagem de integrantes só vale quando todos os integrantes atuais do grupo têm fonte aceita. Se algum estiver em disputa, o grupo fica fora dos critérios de contagem. O gerador descarta grades com alguma casa sem resposta válida e nunca usa a mesma categoria de critério nas linhas e nas colunas.",
          "Um programa consulta a Wikipédia e o Wikidata, guarda a revisão de cada página lida e registra de onde saiu cada fato. Um fato só entra nos jogos quando aponta para uma referência no Wikidata ou para um trecho de uma revisão específica da Wikipédia.",
          "Todo dia às 15:00 UTC, meio-dia em Brasília, um processo automático atualiza a base e monta os jogos do dia seguinte. Cada arquivo passa por uma checagem de formato, e nada vai ao ar se algum falhar.",
        ],
        faq: [
          {
            question: "Por que meu grupo não foi aceito?",
            answer:
              "A casa aceita só quem atende ao critério da linha e ao da coluna ao mesmo tempo. Se o grupo aparece na busca mas não fecha a casa, ele falha em um dos dois critérios. Um grupo que já fechou outra casa também sai da disputa, porque cada grupo vale para uma casa só.",
          },
          { question: "Preciso criar uma conta?", answer: PT_ACCOUNT },
          {
            question: "O jogo muda todo dia?",
            answer:
              "Sim. A grade nova entra no ar à meia-noite no horário de Brasília (03:00 UTC), e todo mundo recebe a mesma grade naquele dia. Se o gerador não conseguir montar uma grade válida, o site repete a grade anterior, desde que ela continue válida.",
          },
        ],
      },
      connections: {
        howToPlayHeading: "Como jogar Conexões de K-pop",
        dataSourcesHeading: "De onde vêm os dados das Conexões de K-pop",
        faqHeading: "Perguntas sobre Conexões de K-pop",
        howToPlay: [
          "O tabuleiro traz 16 nomes de grupos de K-pop. Eles formam 4 categorias de 4 nomes, e cada nome pertence a uma categoria só. Selecione 4 nomes que tenham algo em comum e envie. Se acertar, a categoria sai do tabuleiro e o critério aparece.",
          "Você pode errar 4 vezes. Quando 3 dos 4 nomes escolhidos são da mesma categoria, o jogo avisa que faltou um. O botão Embaralhar muda a posição dos nomes, o que ajuda a enxergar outras combinações. Amarelo marca a categoria mais fácil e roxo, a mais difícil. No fim, o resultado para compartilhar mostra quantas categorias você fechou e quantos erros fez, sem entregar as categorias.",
        ],
        dataSourcesSummary:
          "As categorias vêm da Wikipédia, e o tabuleiro só sai se houver um único jeito de separar os 16 nomes em quatro categorias.",
        dataSources: [
          "As categorias agrupam os nomes pela gravadora ou agência, pela década de formação ou pelo número de integrantes. O gerador só publica tabuleiros em que a separação em 4 grupos de 4 é única. A ordem de dificuldade sai da quantidade de nomes de fora que poderiam se confundir com cada categoria.",
          "As respostas vêm de fatos da Wikipédia e do Wikidata. No fim da partida, Ver fonte mostra a explicação de cada categoria, com links para as fontes e o número da revisão usada. O programa guarda a revisão de cada página e a origem de cada afirmação. A base é atualizada todo dia às 15:00 UTC, meio-dia em Brasília, e o tabuleiro do dia seguinte só vai ao ar depois de passar na checagem de formato.",
        ],
        faq: [
          {
            question: "Por que um nome parece caber em dois grupos?",
            answer:
              "Um nome pode combinar com mais de uma categoria, mas só uma divisão fecha os 4 grupos. Se houver duas divisões possíveis, o tabuleiro é descartado.",
          },
          {
            question: "Todo mundo recebe o mesmo tabuleiro?",
            answer:
              "Sim. O tabuleiro muda à meia-noite no horário de Brasília (03:00 UTC) e é o mesmo para todos os jogadores do dia, então o resultado compartilhado pode ser comparado. Só o tabuleiro do dia está disponível para jogar; ainda não há arquivo de dias anteriores.",
          },
          { question: "O jogo é grátis?", answer: PT_FREE },
        ],
      },
      nameGuess: {
        howToPlayHeading: "Como jogar Adivinhe o nome de K-pop",
        dataSourcesHeading: "De onde vêm os dados de Adivinhe o nome de K-pop",
        faqHeading: "Perguntas sobre Adivinhe o nome de K-pop",
        howToPlay: [
          "Adivinhe o nome de um artista ou grupo de K-pop. A resposta tem 3 a 10 letras, e você tem 6 palpites. O número de casas na tela mostra o tamanho do nome. Espaços e símbolos ficam de fora, então (G)I-DLE vira GIDLE e LE SSERAFIM vira LESSERAFIM.",
          "Depois de cada palpite, as letras mudam de cor. Verde indica a letra certa na posição certa. Amarelo indica que a letra está no nome em outra posição, e cinza indica que ela não aparece. O palpite precisa estar na lista de nomes aceitos. Se não estiver, o jogo avisa e a tentativa não conta. Com as cores de alto contraste, azul e laranja substituem o verde e o amarelo.",
        ],
        dataSourcesSummary:
          "O nome do dia vem de artistas e grupos com fonte na Wikipédia, e só entram palpites da lista aceita.",
        dataSources: [
          "O nome do dia sai dos artistas e grupos do catálogo que têm ao menos um fato com fonte. A lista de palpites aceitos junta os nomes e apelidos do catálogo com o mesmo número de letras e uma lista curta de nomes conhecidos do K-pop. No fim da partida, Ver fonte mostra a estreia, a agência e os integrantes registrados, quando existem, e leva à página do Wikidata.",
          "Um programa consulta a Wikipédia e o Wikidata para montar o catálogo e guarda a revisão de cada página. O nome do dia seguinte é escolhido às 15:00 UTC, meio-dia em Brasília, e o arquivo só é publicado depois da checagem de formato.",
        ],
        faq: [
          {
            question: "Por que (G)I-DLE vira GIDLE?",
            answer:
              "O jogo só conta letras de A a Z. Antes da partida, saem os espaços, os acentos e os símbolos, então (G)I-DLE vira GIDLE e LE SSERAFIM vira LESSERAFIM. O nome da resposta tem de 3 a 10 letras depois dessa limpeza.",
          },
          {
            question: "Por que minha palavra não foi aceita?",
            answer:
              "O palpite precisa estar na lista de nomes aceitos, que reúne os nomes e apelidos do catálogo com o mesmo número de letras da resposta e alguns nomes conhecidos do K-pop. Um nome fora dessa lista é recusado e a tentativa não conta.",
          },
          {
            question: "Tem um nome novo para adivinhar todo dia?",
            answer:
              "Sim. O nome novo entra no ar à meia-noite no horário de Brasília (03:00 UTC) e é o mesmo para todos os jogadores do dia, então o resultado compartilhado pode ser comparado. Só o nome do dia está disponível; ainda não há arquivo de dias anteriores.",
          },
          { question: "Em quais idiomas dá para jogar?", answer: ptLanguages("/en/guess/") },
        ],
      },
      wordSearch: {
        howToPlayHeading: "Como jogar o Caça-palavras de K-pop",
        dataSourcesHeading: "De onde vêm os dados do Caça-palavras de K-pop",
        faqHeading: "Perguntas sobre o Caça-palavras de K-pop",
        howToPlay: [
          "Cada partida tem um tema, como os integrantes de um grupo, os grupos de uma gravadora ou os grupos formados numa década. Os nomes do tema ficam escondidos numa grade de letras, em linha reta na horizontal, na vertical ou na diagonal, e podem estar de trás para frente. A lista ao lado mostra quantas letras tem cada nome.",
          "Para marcar um nome, toque na primeira e na última letra ou arraste de uma ponta à outra. No teclado, as setas movem a seleção, e Enter ou espaço marcam o início e o fim. O cronômetro registra quanto tempo você levou. Se travar, Mostrar palavras revela os nomes.",
        ],
        dataSourcesSummary:
          "Os nomes do tema vêm da Wikipédia e do Wikidata, limpos para caber letra a letra na grade.",
        dataSources: [
          "O tema e os nomes vêm de fatos sobre grupos e integrantes, como a formação, a gravadora e quem faz parte de cada grupo. Os nomes perdem acentos, espaços e símbolos antes de entrar na grade. Se um fato separa um nome dos outros do tema, esse fato vira a pista do nome, por exemplo o ano de nascimento, o ano de formação, a gravadora ou outro grupo do qual a pessoa faz parte. No fim, Ver fonte lista a revisão da Wikipédia ou o item do Wikidata que confirma cada nome.",
          "Os fatos vêm da Wikipédia e do Wikidata, consultadas por um programa que registra a revisão de cada página. O tema do dia seguinte é montado às 15:00 UTC, meio-dia em Brasília, e nada vai ao ar sem passar na checagem de formato do arquivo.",
        ],
        faq: [
          {
            question: "Os nomes podem se cruzar?",
            answer:
              "Podem. Duas palavras podem dividir a mesma casa quando a letra é a mesma para as duas, e o cruzamento vale para as duas ao mesmo tempo.",
          },
          {
            question: "Por que os nomes aparecem sem acento?",
            answer:
              "Antes de entrar na grade, os nomes ficam em maiúsculas e perdem acentos, espaços e símbolos. É o mesmo nome do tema, limpo para caber letra a letra.",
          },
          { question: "Preciso criar uma conta?", answer: PT_ACCOUNT },
        ],
      },
      mapPilot: {
        howToPlayHeading: "Como jogar o Quiz de mapa de K-pop",
        dataSourcesHeading: "De onde vêm os dados do Quiz de mapa de K-pop",
        faqHeading: "Perguntas sobre o Quiz de mapa de K-pop",
        howToPlay: [
          "O quiz de mapa usa a turnê DEADLINE de BLACKPINK. Cada rodada traz 10 datas da agenda oficial. Para cada data, selecione o país do show no mapa ou na lista e toque em Responder. Em telas menores, a lista fica num seletor na barra de baixo, e um toque no mapa aproxima a região, onde dá para tocar países pequenos como Singapura.",
          "Depois da resposta, a barra mostra o país correto e os links da agenda oficial e do MusicBrainz para aquela data. No fim, você vê quantas acertou, e Ver fonte lista as 10 datas com a sua resposta. No teclado, Tab chega a um país, Enter seleciona e Responder envia.",
        ],
        dataSourcesSummary:
          "Cada data entra só quando a agenda oficial, o MusicBrainz e o Wikidata concordam no país do show.",
        dataSources: [
          "Uma data só entra no jogo quando três fontes concordam. A agenda oficial da YG lista a data e a cidade. O MusicBrainz registra o show em um local. O país do local no Wikidata bate com o país que o MusicBrainz registra para ele. Depois, o identificador do Wikidata liga o país ao contorno correspondente no mapa do Natural Earth.",
          "A lista de datas é refeita uma vez por mês. A pergunta é sobre o país que a agenda oficial listou. Uma data na agenda não confirma que o show aconteceu, e o jogo não afirma isso. O MusicBrainz e o Wikidata publicam esses dados sob a licença CC0.",
          "O navegador sorteia a rodada a partir da data, então quem joga no mesmo dia vê as mesmas 10 datas.",
        ],
        faq: [
          {
            question: "Por que o país pode ser diferente do da cidade?",
            answer:
              "A resposta certa é o país de hoje do local do show, confirmado no Wikidata e no MusicBrainz e desenhado com o contorno do Natural Earth. Se as fronteiras mudaram desde o show, o jogo segue o país atual.",
          },
          {
            question: "Por que só há datas da turnê DEADLINE?",
            answer:
              "Porque cada data precisa das três fontes concordando, e a verificação cobre a agenda oficial da turnê DEADLINE de BLACKPINK.",
          },
          { question: "O jogo é grátis?", answer: PT_FREE },
        ],
      },
      timeline: {
        howToPlayHeading: "Como jogar a Linha do Tempo do K-pop",
        dataSourcesHeading: "De onde vêm os dados da Linha do Tempo do K-pop",
        faqHeading: "Perguntas sobre a Linha do Tempo do K-pop",
        howToPlay: [
          "Cada partida traz 5 acontecimentos do K-pop ligados a um tema, como a formação de grupos, o nascimento de artistas ou o lançamento de álbuns, EPs e singles. As datas ficam escondidas. Arraste os cartões ou use os botões ↑ e ↓ para colocar os acontecimentos do mais antigo ao mais recente. Todos recebem os mesmos 5 acontecimentos no dia.",
          "Com a ordem pronta, clique em Verificar ordem. Você tem uma tentativa por dia. O resultado marca cada acontecimento como certo ou errado, revela as datas e mostra a pontuação de 0 a 5. O resultado compartilhado mostra a pontuação e quais acontecimentos você acertou, sem revelar as datas nem a ordem certa.",
        ],
        dataSourcesSummary:
          "Os acontecimentos vêm de datas da Wikipédia e do Wikidata, sempre com anos diferentes na mesma partida.",
        dataSources: [
          "Os acontecimentos vêm das datas de formação de grupos, de nascimento de artistas e de lançamento de álbuns, EPs e singles registradas no Wikidata e na Wikipédia, sempre de 1980 em diante. O cartão de um lançamento só cita o artista quando essa autoria também tem fonte. Os 5 acontecimentos de uma partida têm anos diferentes e pelo menos 30 dias de distância entre um e outro, então dois acontecimentos nunca empatam.",
          "Um programa consulta a Wikipédia e o Wikidata e registra de onde saiu cada data. Os acontecimentos do dia seguinte são escolhidos às 15:00 UTC, meio-dia em Brasília, e o arquivo publicado passa por uma checagem de formato.",
        ],
        faq: [
          {
            question: "O que acontece se dois fatos forem do mesmo ano?",
            answer:
              "Isso não chega a acontecer. O gerador só forma uma partida com acontecimentos de anos diferentes, então não existe empate a ser resolvido.",
          },
          {
            question: "Uma data que só tem o ano vale?",
            answer:
              "Vale. Um acontecimento conhecido só pelo ano conta como o ano inteiro. Como cada partida usa anos diferentes, uma data parcial nunca fica ambígua perto da vizinha.",
          },
          { question: "Em quais idiomas dá para jogar?", answer: ptLanguages("/en/timeline/") },
        ],
      },
      code: {
        howToPlayHeading: "Como jogar o Código de grupos de K-pop",
        dataSourcesHeading: "De onde vêm os dados do Código de grupos de K-pop",
        faqHeading: "Perguntas sobre o Código de grupos de K-pop",
        howToPlay: [
          "O código do dia é uma sequência de 4 grupos distintos, escolhidos entre os 6 símbolos do tabuleiro. Escolha um grupo para cada uma das 4 posições e envie o palpite. Você tem 10 tentativas.",
          "Depois de cada tentativa, o jogo mostra dois números: quantos grupos estão na posição exata e quantos pertencem ao código, mas estão em outra posição. Os números são agregados e nunca indicam quais posições você acertou, então um palpite com 2 exatos não diz quais duas posições estão certas. No fim, o resultado revela a sequência e lista a classificação de cada grupo no Wikidata, com a revisão consultada.",
          "Se o código do dia não for publicado, a página avisa e oferece tentar novamente, porque a publicação diária pode sair sem este arquivo sem bloquear os outros jogos.",
        ],
        dataSourcesSummary:
          "Os grupos vêm do catálogo com classificação no Wikidata; a sequência do dia é um desafio de lógica, não um fato.",
        dataSources: [
          "Os seis símbolos saem do catálogo de grupos aceitos, cada um com uma classificação de tipo musical registrada no Wikidata, apontando para a revisão consultada. O gerador sorteia os símbolos e a sequência secreta com uma semente derivada da data, então o mesmo dia e o mesmo catálogo produzem sempre o mesmo código, e todo mundo joga a mesma sequência.",
          "A sequência é um desafio de lógica, não um fato: o jogo não afirma nenhuma relação entre os grupos que formam o código. Cada resposta leva ao item do Wikidata que classifica o grupo. A licença do Wikidata é CC0.",
        ],
        faq: [
          {
            question: "Por que os números não mostram quais posições acertei?",
            answer:
              "Porque a informação do jogo é essa mesma: o palpite só devolve quantos grupos estão exatos e quantos estão deslocados. Saber quais posições acertou tornaria o jogo outro; descobrir isso com poucas tentativas é o desafio.",
          },
          {
            question: "Todo mundo recebe o mesmo código?",
            answer:
              "Sim. A sequência muda à meia-noite no horário de Brasília e é a mesma para todos os jogadores do dia, então o resultado compartilhado pode ser comparado. Se o arquivo do dia não for gerado, a página avisa e o código fica indisponível até o dia seguinte.",
          },
          { question: "Preciso criar uma conta?", answer: PT_ACCOUNT },
        ],
      },
      crossword: {
        howToPlayHeading: "Como jogar a Cruzadinha de K-pop",
        dataSourcesHeading: "De onde vêm os dados da Cruzadinha de K-pop",
        faqHeading: "Perguntas sobre a Cruzadinha de K-pop",
        howToPlay: [
          "A grade tem nomes de grupos de K-pop que se cruzam nas letras em comum. Toque ou clique em uma pista para escolher a palavra e escreva o nome do grupo. A cada letra, o jogo passa ao quadrado seguinte. Num cruzamento, toque de novo no quadrado para trocar entre horizontal e vertical. No teclado, as setas movem na direção da seta e Tab passa ao próximo quadrado.",
          "Escreva o nome sem espaços, pontuação ou acentos e mantenha os números: um dígito ocupa um quadrado. Uma letra num cruzamento vale para as duas palavras.",
          "Use Verificar respostas quantas vezes quiser. Cada verificação marca os quadrados vazios ou errados; quando todos estão certos, a partida termina. Ao confirmar Revelar respostas, a partida termina e mostra os nomes. No fim, Ver fonte lista cada pista com o trecho citado e o link da revisão da Wikipédia.",
        ],
        dataSourcesSummary:
          "As pistas vêm de fatos da Wikipédia, e a grade só sai quando há um único encaixe dos nomes.",
        dataSources: [
          "As pistas saem de fatos aceitos no banco do projeto, como o ano de formação, a gravadora e os integrantes de cada grupo. Cada fato tem evidência numa revisão da Wikipédia, com o identificador da página, o número da revisão e a posição do trecho citado. Antes de publicar, a seleção compara cada pista com todos os grupos do catálogo coletado e recusa a pista que sirva para mais de um grupo. Essa prova vale para o catálogo coletado, não para todos os grupos de K-pop que existem.",
          "A grade muda todo dia, sem repetir grupos da véspera, e só sai quando o gerador prova um único encaixe dos grupos nas pistas; senão, o dia fica sem cruzadinha. Antes de mostrar a grade, o navegador recalcula a impressão SHA-256 do arquivo e confere cruzamentos, numeração e fontes. Os textos da Wikipédia seguem a licença CC BY-SA 4.0 e os dados do Wikidata são CC0.",
        ],
        faq: [
          {
            question: "A cruzadinha muda todo dia?",
            answer:
              "Sim, à meia-noite de Brasília, com a mesma grade para todos no dia. O progresso fica salvo neste navegador, e a partida concluída entra uma única vez nas suas estatísticas.",
          },
          {
            question: "Por que a grade aceita só um jeito de escrever o nome?",
            answer:
              "A grade usa a grafia principal do grupo no catálogo, em maiúsculas e sem espaços, pontuação ou acentos. Apelidos e outras grafias não entram na grade, mas a seleção confere que nenhum apelido de um grupo coincide com o nome de outro.",
          },
          {
            question: "O que conta como vitória nas estatísticas?",
            answer:
              "Resolver a grade com Verificar respostas conta como vitória. Revelar respostas conta como partida jogada, sem vitória. Jogar de novo depois do fim não muda as estatísticas.",
          },
          { question: "O jogo é grátis?", answer: PT_FREE },
        ],
      },
      strands: {
        howToPlayHeading: "Como jogar Palavras conectadas de K-pop",
        dataSourcesHeading: "De onde vêm os dados de Palavras conectadas de K-pop",
        faqHeading: "Perguntas sobre Palavras conectadas de K-pop",
        howToPlay: [
          "O tema do dia aparece no topo. Ligue letras vizinhas, inclusive nas diagonais, para formar as palavras do tema. Cada célula entra em no máximo uma palavra, e todas as letras da grade fazem parte da solução.",
          "Arraste para traçar a trilha e solte para confirmar. No toque célula a célula, use Confirmar ou Enter para validar e Limpar ou Esc para descartar. No teclado, mova com as setas e estenda com Espaço.",
          "A palavra-chave do tema liga dois lados opostos da grade e resume o tema. O progresso mostra quantas palavras você achou e se a palavra-chave do tema já saiu. No fim, Ver fonte lista a revisão que confirma cada nome.",
        ],
        dataSourcesSummary:
          "As palavras vêm de temas da Wikipédia, e a grade só vai ao ar se as trilhas cobrirem as letras de um jeito só.",
        dataSources: [
          "As palavras saem de temas de elencos e décadas montados com fatos aceitos no banco do projeto. Cada nome aponta para uma revisão da Wikipédia ou do Wikidata, com o local do trecho citado. O gerador só publica a grade quando prova uma única cobertura das palavras nas trilhas, com a palavra-chave do tema ligando lados opostos.",
          "A grade muda todo dia. Se o solver não fecha uma solução única, o dia sai sem este arquivo e a página avisa. Antes de mostrar a grade, o navegador confere a estrutura e o hash do arquivo. Os textos da Wikipédia seguem a licença CC BY-SA 4.0 e os dados do Wikidata são CC0.",
        ],
        faq: [
          {
            question: "O que é a palavra-chave do tema?",
            answer:
              "É a palavra mais longa do tema. Ela liga dois lados opostos da grade e resume o tema do dia. Conta como uma das palavras a achar.",
          },
          {
            question: "Todo mundo joga a mesma grade?",
            answer:
              "Sim. A grade muda à meia-noite de Brasília e é a mesma para todos no dia. Se o arquivo do dia não for gerado, a página avisa e o jogo fica indisponível até o dia seguinte.",
          },
          { question: "Em quais idiomas dá para jogar?", answer: ptLanguages("/en/strands/") },
        ],
      },
    },
  },
  en: {
    dataSourcesDetailsLabel: "For the curious",
    games: {
      grid: {
        howToPlayHeading: "How to play the K-pop Group Grid",
        dataSourcesHeading: "Where the K-pop Group Grid data comes from",
        faqHeading: "K-pop Group Grid FAQ",
        howToPlay: [
          "The grid has 3 rows and 3 columns. Each row and each column carries a rule about K-pop groups, such as the agency, the formation decade or the number of members. For each of the 9 squares, pick a group that matches both its row and its column.",
          "You get 9 guesses for 9 squares, and a wrong guess still uses one up. A group can fill only one square, so if a name fits several crossings, save it for the square with the fewest options. The search box only lists groups from the game's catalog, so spelling and romanization won't trip you up.",
          "When the game ends, the answers screen lists every group that would have counted in each square, along with the source behind each rule.",
        ],
        dataSourcesSummary:
          "Every answer comes from Wikipedia and Wikidata, and every square in the grid has at least one valid answer.",
        dataSources: [
          "The rules are built from each group's formation date, record label and member list. A member count is used only when every current member of the group has an accepted source. If any member is disputed, the group is left out of the member-count rules. The generator rejects any grid with an empty square and never uses the same kind of rule on both axes.",
          "A program reads the Wikipedia and Wikidata APIs, stores the revision of every page it reads and records where each fact came from. A fact reaches the games only if it points to a Wikidata reference or to a passage in a specific Wikipedia revision.",
          "Every day at 15:00 UTC, noon in São Paulo, an automated process refreshes the database and builds the next day's games. Each file goes through a format check, and nothing goes live when one of them fails.",
        ],
        faq: [
          {
            question: "Why wasn't my group accepted?",
            answer:
              "A square only takes a group that matches both its row and its column. If the group shows up in the search but doesn't complete the square, it fails one of the two rules. A group that already filled another square is out too, because each group fills one square only.",
          },
          { question: "Do I need an account?", answer: EN_ACCOUNT },
          {
            question: "Does the puzzle change every day?",
            answer:
              "Yes. A new grid goes live at midnight São Paulo time (03:00 UTC), and everyone plays the same one that day. If the generator can't build a valid grid, the site repeats the previous one as long as it stays valid.",
          },
        ],
      },
      connections: {
        howToPlayHeading: "How to play K-pop Connections",
        dataSourcesHeading: "Where the K-pop Connections data comes from",
        faqHeading: "K-pop Connections FAQ",
        howToPlay: [
          "The board shows 16 K-pop group names. They split into 4 categories of 4, and each name belongs to exactly one category. Pick 4 names that share something and submit them. If you're right, the category leaves the board and its label is revealed.",
          "You can make 4 mistakes. When 3 of your 4 picks belong to the same category, the game tells you you're one away. Shuffle moves the names around, which can help you spot a different grouping. Yellow marks the easiest category and purple the hardest. At the end, the shareable result shows how many categories you solved and how many mistakes you made, without giving the categories away.",
        ],
        dataSourcesSummary:
          "The categories come from Wikipedia, and the board only goes live when there is one way to split the 16 names into four categories.",
        dataSources: [
          "Categories group the names by record label or agency, by formation decade or by member count. The generator only publishes boards whose split into 4 groups of 4 is unique. The difficulty order comes from how many outside names could be confused with each category.",
          "The answers come from facts on Wikipedia and Wikidata. At the end of the game, Show source lists each category's explanation, links to its sources and the revision number used. The program stores the revision of every page and the origin of every claim. The database is refreshed every day at 15:00 UTC, noon in São Paulo, and the next board goes live only after its format check passes.",
        ],
        faq: [
          {
            question: "What are the connections in K-pop Connections?",
            answer:
              "Each board hides 4 connections, one for each set of 4 names. A connection is something the 4 groups share: the same record label or agency, the same formation decade or the same number of members. A category's label appears when you solve it, and Show source explains each one at the end of the game.",
          },
          {
            question: "Why does a name seem to fit two groups?",
            answer:
              "A name can fit more than one category, but only one split completes all four groups. If two splits work, the board is thrown out.",
          },
          {
            question: "Does everyone get the same board?",
            answer:
              "Yes. The board changes at midnight São Paulo time (03:00 UTC) and is the same for every player that day, so shared results can be compared. Only today's board is available to play; there is no archive of past boards yet.",
          },
          { question: "Is it free?", answer: EN_FREE },
        ],
      },
      nameGuess: {
        howToPlayHeading: "How to play K-pop Name Guess",
        dataSourcesHeading: "Where the K-pop Name Guess data comes from",
        faqHeading: "K-pop Name Guess FAQ",
        howToPlay: [
          "Guess the name of a K-pop artist or group. The answer is 3 to 10 letters long, and you have 6 guesses. The row of tiles shows how long the name is. Spaces and symbols are dropped, so (G)I-DLE becomes GIDLE and LE SSERAFIM becomes LESSERAFIM.",
          "After each guess the tiles change color. Green means the right letter in the right spot. Yellow means the letter is in the name but somewhere else, and gray means it isn't in the name at all. A guess has to be on the list of accepted names. If it isn't, the game tells you and the attempt doesn't count. High-contrast mode swaps green and yellow for blue and orange.",
        ],
        dataSourcesSummary:
          "Today's name comes from artists and groups sourced on Wikipedia, and only guesses on the accepted list count.",
        dataSources: [
          "Today's name is picked from artists and groups in the catalog that have at least one sourced fact. The accepted guesses combine the catalog's names and aliases that have the same number of letters with a short list of well-known K-pop names. When the game ends, Show source lists the debut year, agency and members on record, when there are any, and links to the Wikidata entry.",
          "A program reads the Wikipedia and Wikidata APIs to build the catalog and stores the revision of every page. The next day's name is picked at 15:00 UTC, noon in São Paulo, and the file is published only after its format check.",
        ],
        faq: [
          {
            question: "Why does (G)I-DLE become GIDLE?",
            answer:
              "The game only counts letters A through Z. Spaces, accents and symbols are dropped before the round starts, so (G)I-DLE becomes GIDLE and LE SSERAFIM becomes LESSERAFIM. After that cleanup, the answer is 3 to 10 letters long.",
          },
          {
            question: "Why wasn't my word accepted?",
            answer:
              "A guess has to be on the list of accepted names, which combines the catalog's names and aliases with the same number of letters as the answer plus a few well-known K-pop names. A name that isn't on the list is refused and the attempt doesn't count.",
          },
          {
            question: "Is there a new Name Guess every day?",
            answer:
              "Yes. A new name goes live at midnight São Paulo time (03:00 UTC), and everyone gets the same one that day, so shared results can be compared. Only today's name is available to play; there is no archive of past days yet.",
          },
          { question: "Which languages can I play in?", answer: enLanguages("/pt-br/adivinhe/") },
        ],
      },
      wordSearch: {
        howToPlayHeading: "How to play the K-pop Word Search",
        dataSourcesHeading: "Where the K-pop Word Search data comes from",
        faqHeading: "K-pop Word Search FAQ",
        howToPlay: [
          "Each puzzle has a theme, such as the members of one group, the groups on one record label or the groups that formed in one decade. The names are hidden in a grid of letters in straight lines, across, down or diagonally, and they can run backwards. The list beside the grid shows how many letters each name has.",
          "To mark a name, tap its first and last letter or drag from one end to the other. On a keyboard, the arrow keys move around the grid and Enter or Space marks the start and the end. A timer tracks how long you take. If you get stuck, Show words reveals the names.",
        ],
        dataSourcesSummary:
          "Theme names come from Wikipedia and Wikidata, cleaned so they fit letter by letter in the grid.",
        dataSources: [
          "Themes and names come from facts about groups and their members, such as who belongs to each group, when it formed and which label it is on. Names lose accents, spaces and symbols before they go into the grid. When a fact sets one name apart from the rest of the theme, that fact becomes the name's clue, for example a birth year, a formation year, a record label or another group the person belongs to. At the end, Show source lists the Wikipedia revision or Wikidata entry behind each name.",
          "The facts come from Wikipedia and Wikidata, read by a program that records the revision of every page. The next theme is built at 15:00 UTC, noon in São Paulo, and nothing goes live without passing the file's format check.",
        ],
        faq: [
          {
            question: "Can names cross each other?",
            answer:
              "They can. Two names can share the same square when the letter is the same for both, and the crossing counts for both at once.",
          },
          {
            question: "Why do the names show up without accents?",
            answer:
              "Before entering the grid, names are uppercased and lose accents, spaces and symbols. It's the same theme name, cleaned up to fit letter by letter.",
          },
          { question: "Do I need an account?", answer: EN_ACCOUNT },
        ],
      },
      mapPilot: {
        howToPlayHeading: "How to play the K-pop Map Quiz",
        dataSourcesHeading: "Where the K-pop Map Quiz data comes from",
        faqHeading: "K-pop Map Quiz FAQ",
        howToPlay: [
          "The map quiz is built on BLACKPINK's DEADLINE world tour. Each round has 10 dates from the official schedule. For each date, select the country of the show on the map or from the list, then press Answer. On smaller screens the list sits in a menu in the bottom bar, and a tap on the map zooms into that region, where small countries such as Singapore can be tapped.",
          "After you answer, the bar shows the correct country with links to the official schedule and to MusicBrainz for that date. At the end you see your score, and Show source lists all 10 dates with your answer. With a keyboard, Tab moves between countries, Enter selects one, and Answer submits.",
        ],
        dataSourcesSummary:
          "A date enters only when the official schedule, MusicBrainz and Wikidata agree on the country of the show.",
        dataSources: [
          "A date makes it into the game only when three sources agree. YG's official schedule lists the date and city, MusicBrainz records the concert at a venue, and the venue's country on Wikidata matches the one MusicBrainz records. The country's Wikidata ID then links it to the matching shape on the Natural Earth map.",
          "The date list is rebuilt once a month. The question asks which country the official schedule listed. A date on the schedule doesn't prove the show happened, and the game doesn't claim it did. MusicBrainz core data and Wikidata are published under CC0.",
          "Your browser draws each day's round from the date, so everyone playing on the same day sees the same 10 dates.",
        ],
        faq: [
          {
            question: "What if the city's country changed since the show?",
            answer:
              "The right answer is the venue's country today, confirmed on Wikidata and MusicBrainz and drawn with the Natural Earth shape. If borders moved since the show, the game follows the country as it is now.",
          },
          {
            question: "Why are there only DEADLINE tour dates?",
            answer:
              "Because every date needs the three sources to agree, and that check covers BLACKPINK's official DEADLINE tour schedule.",
          },
          { question: "Is it free?", answer: EN_FREE },
        ],
      },
      timeline: {
        howToPlayHeading: "How to play the K-pop Timeline",
        dataSourcesHeading: "Where the K-pop Timeline data comes from",
        faqHeading: "K-pop Timeline FAQ",
        howToPlay: [
          "Each puzzle has 5 K-pop events tied to a theme, such as when groups formed, when artists were born or when records came out. The dates are hidden. Drag the cards, or use the ↑ and ↓ buttons, to put the events in order from earliest to latest. Everyone gets the same 5 events that day.",
          "When you're happy with the order, click Check order. You get one attempt a day. The result marks each event right or wrong, reveals the dates and gives you a score out of 5. The shareable result shows your score and which events you got right, without revealing the dates or the right order.",
        ],
        dataSourcesSummary:
          "Events come from Wikipedia and Wikidata dates, always with different years in the same puzzle.",
        dataSources: [
          "Events come from group formation dates, artist birth dates and release dates of albums, EPs and singles recorded on Wikidata and Wikipedia, always from 1980 on. A release card names the artist only when that credit also has a source. The 5 events in a puzzle fall in different years, with at least 30 days between any two of them, so no two events can tie.",
          "A program reads the Wikipedia and Wikidata APIs and records where each date came from. The next day's events are picked at 15:00 UTC, noon in São Paulo, and the published file goes through a format check.",
        ],
        faq: [
          {
            question: "What happens if two facts fall in the same year?",
            answer:
              "That never comes up. The generator only assembles a puzzle from events in different years, so there is no tie to settle.",
          },
          {
            question: "Does a date known only by its year count?",
            answer:
              "It does. An event known only by its year counts as the whole year. Because each puzzle uses different years, a partial date is never ambiguous next to its neighbor.",
          },
          { question: "Which languages can I play in?", answer: enLanguages("/pt-br/linha-do-tempo/") },
        ],
      },
      code: {
        howToPlayHeading: "How to play the K-pop Group Code",
        dataSourcesHeading: "Where the K-pop Group Code data comes from",
        faqHeading: "K-pop Group Code FAQ",
        howToPlay: [
          "The daily code is a sequence of 4 distinct groups chosen from the board's 6 symbols. Pick a group for each of the 4 positions and submit your guess. You get 10 attempts.",
          "After each attempt, the game shows two numbers: how many groups are in the exact position and how many belong to the code but sit in another one. The numbers are aggregates and never say which positions you got right, so an attempt with 2 exact does not tell you which two. At the end, the result reveals the sequence and lists each group's classification on Wikidata, with the revision consulted.",
          "If the day's code is not published, the page says so and offers a retry, because the daily publish can go out without this file without blocking the other games.",
        ],
        dataSourcesSummary:
          "The groups come from the catalog with a Wikidata classification; the day's sequence is a logic challenge, not a fact.",
        dataSources: [
          "The six symbols come from the accepted group catalog, each with a music type classification recorded on Wikidata, pointing at the consulted revision. The generator draws the symbols and the secret sequence from a date-derived seed, so the same day and the same catalog always produce the same code, and everyone plays the same sequence.",
          "The sequence is a logic challenge, not a fact: the game claims no relationship between the groups that form the code. Each answer links to the Wikidata item that classifies the group. Wikidata's license is CC0.",
        ],
        faq: [
          {
            question: "Why don't the numbers show which positions I got right?",
            answer:
              "Because that is all the information the game gives: a guess returns only how many groups are exact and how many are misplaced. Knowing which positions are right would be a different game; finding that out in few attempts is the challenge.",
          },
          {
            question: "Does everyone get the same code?",
            answer:
              "Yes. The sequence changes at midnight São Paulo time and is the same for every player that day, so shared results can be compared. If the day's file is not generated, the page says so and the code stays unavailable until the next day.",
          },
          { question: "Do I need an account?", answer: EN_ACCOUNT },
        ],
      },
      crossword: {
        howToPlayHeading: "How to play the K-pop Crossword",
        dataSourcesHeading: "Where the K-pop Crossword data comes from",
        faqHeading: "K-pop Crossword FAQ",
        howToPlay: [
          "The grid holds K-pop group names that cross at shared letters. Tap or click a clue to pick its word, then type the group's name. After each letter the game moves to the next square. Where two words cross, tap the square again to switch between across and down. With a keyboard, the arrows move in their direction and Tab moves to the next square.",
          "Type the name without spaces, punctuation or accents, and keep any digits: a digit takes one square. A letter where two words cross counts for both.",
          "Check your answers as often as you like. Each check marks empty or wrong squares; once every square is right, the round ends. Confirming Reveal answers ends the round and shows the names. At the end, Show source lists each clue with the quoted passage and a link to the Wikipedia revision.",
        ],
        dataSourcesSummary:
          "The clues come from Wikipedia facts, and the grid only goes live when there is a single fit for the names.",
        dataSources: [
          "The clues come from accepted facts in the project database, such as each group's formation year, record label and members. Every fact has evidence in a Wikipedia revision, with the page ID, the revision number and the position of the quoted passage. Before publishing, the selection compares each clue with every group in the collected catalog and rejects a clue that fits more than one group. That check covers the collected catalog, not every K-pop group in existence.",
          "The grid changes every day, with no group from the day before, and comes out only when the generator proves a single fit of the groups to the clues; otherwise the day has no crossword. Before showing the grid, the browser recomputes the file's SHA-256 fingerprint and checks crossings, numbering and sources. Wikipedia text is licensed CC BY-SA 4.0 and Wikidata data is CC0.",
        ],
        faq: [
          {
            question: "Does the crossword change every day?",
            answer:
              "Yes, at midnight Brasília time, with the same grid for everyone that day. Your progress is saved in this browser, and a finished round counts once in your stats.",
          },
          {
            question: "Why does the grid accept only one spelling?",
            answer:
              "The grid uses the group's main spelling in the catalog, in capitals and without spaces, punctuation or accents. Aliases and other spellings stay out of the grid, but the selection checks that no group's alias matches another group's name.",
          },
          {
            question: "What counts as a win in the stats?",
            answer:
              "Solving the grid with Check answers counts as a win. Reveal answers counts as a played round without a win. Playing again after the end does not change your stats.",
          },
          { question: "Is it free?", answer: EN_FREE },
        ],
      },
      strands: {
        howToPlayHeading: "How to play K-pop Strands",
        dataSourcesHeading: "Where the K-pop Strands data comes from",
        faqHeading: "K-pop Strands FAQ",
        howToPlay: [
          "Today's theme sits at the top. Link neighboring letters, including diagonals, to form the theme words. Each cell belongs to at most one word, and every letter on the board is part of the solution.",
          "Drag to draw a trail and release to confirm. With cell-by-cell taps, use Confirm or Enter to check and Clear or Esc to discard. With a keyboard, move with the arrows and extend with Space.",
          "The theme phrase spans opposite sides of the board and names the theme. Progress shows how many words you found and whether the theme phrase is out. At the end, Show source lists the revision behind each name.",
        ],
        dataSourcesSummary:
          "The words come from Wikipedia themes, and the board only goes live when the trails cover the letters in one way.",
        dataSources: [
          "The words come from roster and decade themes built from accepted facts in the project database. Each name points to a Wikipedia or Wikidata revision and the place of the quoted passage. The generator publishes a grid only when it proves a single covering of the words by trails, with the theme phrase spanning opposite sides.",
          "The grid changes every day. If the solver cannot close a unique solution, the day ships without this file and the page says so. Before showing the grid, the browser checks the file's structure and hash. Wikipedia text is licensed CC BY-SA 4.0 and Wikidata data is CC0.",
        ],
        faq: [
          {
            question: "What is the theme phrase?",
            answer:
              "It is the longest theme word. It spans opposite sides of the board and names today's theme. It counts as one of the words to find.",
          },
          {
            question: "Does everyone play the same grid?",
            answer:
              "Yes. The grid changes at midnight Brasília time and is the same for everyone that day. If the day's file is not generated, the page says so and the game stays unavailable until the next day.",
          },
          { question: "Which languages can I play in?", answer: enLanguages("/pt-br/palavras-conectadas/") },
        ],
      },
    },
  },
};
