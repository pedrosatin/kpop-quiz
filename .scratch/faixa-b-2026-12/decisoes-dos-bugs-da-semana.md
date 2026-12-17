# Decisões de arquitetura tiradas dos bugs da semana

17/12/2026. Três problemas, o que os teria evitado e onde essa regra está hoje.

## 1. Quiz: o banco era revalidado a cada sessão ([#643](https://github.com/pedrosatin/kpop-quiz/pull/643))

**O que quebrou:** o runner diário levava 337 s, porque `create_session` revalidava as 20 mil perguntas em cada uma das 36 sessões (cerca de 232 s). Foi um problema de tempo; os dados publicados estavam corretos.

**Decisão que teria evitado:** deixar explícito quem valida o quê entre o gerador e o publicador. Quem monta um lote a partir de um banco que não muda valida o banco uma vez, antes do lote. Cada sessão valida só o que ela mesma produz. Quem chama `create_session` avulsa continua com a validação completa por padrão. O custo de um lote deve ser medido quando o número de sessões cresce.

**Onde vive hoje:** no código. `create_session(..., dataset_validated=True)` em `kpop_scraping/quiz_session.py`, usado por `_quiz_sessions` (`daily_puzzles_runner.py`) e pelo `main` de `web_publish.py`, que chamam `validate_dataset` antes. Não está no `AGENTS.md`. Limite: `dataset_validated=True` é uma promessa de quem chama, e nada impede passar a opção sem ter validado.

## 2. Mapa: o toque durante a animação de zoom caía fora do país ([#642](https://github.com/pedrosatin/kpop-quiz/pull/642))

**O que quebrou:** um toque durante os 200 ms do zoom para fora terminava a animação antes de medir o mapa, e o ponto era convertido com a geometria final, cerca de 23 px fora do país.

**Decisão que teria evitado:** medida de layout tem prazo de validade. O retângulo usado para converter o toque é o do quadro que o jogador viu, capturado no `pointerdown`, com a transformação em andamento, e antes de qualquer ação que mude a tela. A revisão da [#611](https://github.com/pedrosatin/kpop-quiz/pull/611) já tinha achado um caso parecido: o retângulo guardado envelhecia depois de rolar a página. Para calcular o tamanho da caixa, ao contrário, a medida deve ignorar a transformação.

**Onde vive hoje:** no código, com testes em `MapPilotMap.test.tsx` e `map-small-countries.spec.ts`. `useMapZoom.ts` captura o retângulo no `pointerdown`; `useMapZoomFlip.ts` mede de novo no gesto do jogador; `useMapBox.ts` usa a caixa de layout. Não está no `DESIGN.md`.

## 3. Erro de tipos que só apareceu no CI ([#611](https://github.com/pedrosatin/kpop-quiz/pull/611), regra registrada na [#614](https://github.com/pedrosatin/kpop-quiz/pull/614))

**O que quebrou:** a validação local usou `npx astro build`, que não roda `astro check`, e o erro de tipos só apareceu no CI.

**Decisão que teria evitado:** a checagem de tipos faz parte do próprio comando de build, e o CI é a barreira obrigatória. Ninguém precisa lembrar de um segundo comando. Localmente, validar com `npm run check` ou `npm --prefix web run build`. Um hook de pre-push ficou de fora na #614: custaria cerca de 21 s por push e o CI já pega o erro.

**Onde vive hoje:** `web/package.json` (`build` é `astro check && astro build`), `.github/workflows/pages.yml` (roda `npm run build` nas PRs) e `AGENTS.md`, seção "Comandos canônicos".
