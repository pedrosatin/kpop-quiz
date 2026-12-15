# DM Sans

Arquivo de fonte variável autohospedado para o texto corrido e os controles da aplicação.

| Propriedade | Valor |
| :--- | :--- |
| Família tipográfica | DM Sans variável |
| Arquivo | `DMSans-latin-wght.woff2` |
| Formato | WOFF2 |
| Algarismos | Proporcionais. A família não tem `tnum` nem glifos tabulares, então `tabular-nums` não tem efeito; número que muda a cada segundo usa a Bricolage Grotesque |
| Eixo variável | `wght` de 100 a 1000 (o arquivo não traz o eixo `opsz`) |
| Recorte | Latin, Latin estendido A e B, setas ← ↑ → ↓, ∞, ≤, ≥, euro e sinais de menos e divisão. A família não tem ✓, ✕, ✗, ① a ④, ■ e □; esses caracteres saem na fonte do sistema |
| unicode-range | O mesmo intervalo de `web/scripts/subset-fonts.sh`, declarado em `web/src/styles/base.css` |
| Cache | Cloudflare Pages: `Cache-Control: public, max-age=31536000, immutable` em `/fonts/*.woff2` (`web/public/_headers`) |
| Origem do arquivo | `DMSans[opsz,wght].ttf` versão 4.004, de `ofl/dmsans/` no repositório [google/fonts](https://github.com/google/fonts) (commit `db50662a`), recortado por `web/scripts/subset-fonts.sh` com `opsz` 14 fixo, a mesma instância do pacote `@fontsource-variable/dm-sans` 5.3.0 |
| Repositório de origem | [googlefonts/dm-fonts](https://github.com/googlefonts/dm-fonts) |
| Autoria | Colophon Foundry, Jonny Pinhorn |
| Licença | SIL Open Font License 1.1, descrita nos arquivos `OFL.txt` e `AUTHORS.txt` |
