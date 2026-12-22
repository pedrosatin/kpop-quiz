import type { GameAboutMessages } from "./game-about";

const PT_FREE =
  "Sim. Todos os jogos do K-pop Quiz são gratuitos e rodam no navegador, no celular ou no computador, sem instalar nada.";
const PT_ACCOUNT =
  "Não. O site não tem cadastro nem login. A sequência de dias e as estatísticas ficam guardadas no próprio navegador. Para levar esses números a outro aparelho, use as opções de exportar e importar na janela de estatísticas.";
const ptLanguages = (enPath: string) =>
  `Em português e em inglês. O link English no topo da página abre a versão em inglês, em kpopquiz.online${enPath}, com o mesmo desafio do dia.`;
const ptNameGuessWordle = (_enPath: string) =>
  "Sim. Funciona como o Wordle, com nomes do K-pop: você tem 6 palpites para achar o idol ou grupo do dia, e as casas ficam verdes, amarelas ou cinzas depois de cada palpite. O nome é o mesmo para todo mundo e muda à meia-noite de São Paulo.";

export const gameAbout: GameAboutMessages = {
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
              "Sim. O tabuleiro muda à meia-noite no horário de Brasília (03:00 UTC) e é o mesmo para todos os jogadores, então o resultado compartilhado pode ser comparado. Só o tabuleiro do dia está disponível para jogar; ainda não há arquivo de dias anteriores.",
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
          "O nome do dia sai dos artistas e grupos do catálogo que têm ao menos um fato com fonte. A lista de palpites aceitos junta os nomes e apelidos do catálogo com o mesmo número de letras e uma lista curta de nomes conhecidos do K-pop. Quando há dados com fonte, você pode pedir até duas pistas sobre a década de formação, a gravadora ou o grupo do artista. O resultado e o texto de compartilhamento mostram quantas pistas você usou. No fim, Ver fonte abre os dados da resposta e o link da revisão citada.",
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
              "Sim. O nome novo entra no ar à meia-noite no horário de Brasília (03:00 UTC) e é o mesmo para todos os jogadores, então o resultado compartilhado pode ser comparado. O arquivo reúne os dias anteriores.",
          },
          { question: "É um Wordle de K-pop?", answer: ptNameGuessWordle("/en/guess/") },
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
  };
