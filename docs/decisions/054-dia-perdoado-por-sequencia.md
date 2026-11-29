# ADR 054. Um dia perdoado por sequência

## Status

Aprovado em 2026-11-29.

## Contexto

Uma ausência de um dia encerrava a sequência geral e as sequências por jogo, mesmo após vários dias de participação.

## Decisão

Cada sequência tem um dia perdoado. Duas datas de participação separadas por exatamente dois dias civis mantêm a sequência se o perdão estiver disponível. Só o dia jogado soma um ao total. Uma segunda lacuna ou dois dias ausentes encerram a sequência; a próxima participação começa em 1 com perdão disponível. As datas seguem `America/Sao_Paulo`, com virada à meia-noite.

A sequência geral conta participação diária, com vitória ou derrota. A sequência por jogo exige vitória; derrota a encerra mesmo com perdão disponível. Jogo livre e arquivo não alteram o perdão. Datas anteriores ao último registro não alteram a sequência.

O campo opcional `graceDayUsed` em cada bloco de estatísticas registra o uso. Ausência ou `false` significa disponível, preservando arquivos de versão 1. Exportação e importação mantêm o estado. A interface mostra "1 dia de folga usado" apenas na sequência atual com perdão gasto e explica a regra em português e inglês.

## Consequências

A recuperação de uma ausência não exige rede nem histórico de publicações. Dias sem publicação seguem a mesma regra de ausência. O perdão só é aplicado quando chega a próxima partida diária; não soma dias sem partida nem protege contra derrota.
