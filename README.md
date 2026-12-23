# ShalomVS — Player Local de VS (Multitrack) & Metrônomo para Bandas

Aplicativo local para rodar **VS (Virtual Sound / Multitracks)** separando cada instrumento por faixa, com **Click (Metrônomo) de alta precisão**, **Tap Tempo** e roteamento de saída em **Estéreo, Mono e Split L/R** (Click/Guia no canal esquerdo e instrumentos no canal direito).

## Referências Open-Source no GitHub
A arquitetura do motor de áudio e da interface foi inspirada em projetos open-source voltados para música ao vivo e multitrack:
- **adedayo/psalm-stage** — Player de multitrack para louvor com click preciso baseado no clock do `AudioContext`.
- **vrslev/playbacker** — Aplicação web local leve para gerenciamento de backing tracks, metrônomo e guias ao vivo.
- **bryankwandou/stemloom** — Mixer multitrack 100% local no navegador com ganho, pan, mute e solo por faixa.
- **brizons/openvamp** & **otonielpv/LibreTracks** — Soluções abertas focadas em performance de bandas ao vivo.

## Como executar localmente
```bash
bun run dev
```
Abra `http://localhost:3000` no navegador (Chrome ou Edge recomendados para seleção de interface de áudio).

## Recursos Principais
- **Multitrack Sincronizado (Web Audio API):** Importe múltiplos arquivos (`WAV`, `MP3`, `OGG`, `FLAC`) arrastando para a tela. Identificação automática de instrumentos e cores.
- **Mixer Completo por Faixa:** Volume individual, Mute (`M`), Solo (`S`), Pan rápido (`L` / `C` / `R`), Medidor VU em tempo real e Waveform clicável para navegar.
- **Saída Estéreo, Mono e Split L/R:**
  - `STEREO`: Saída estéreo normal respeitando o panorama de cada faixa.
  - `MONO`: Soma L+R em sinal mono idêntico nos dois lados.
  - `SPLIT L/R`: Envia automaticamente **Click + Faixas de Guia** para o canal Esquerdo (`L`) e os **Instrumentos VS** para o canal Direito (`R`).
- **Metrônomo com Tap Tempo:** Agendador *look-ahead* sem atraso, compassos (`4/4`, `3/4`, `6/8`, `2/4`, `5/4`, `7/8`), subdivisões, 4 timbres de click, controle de volume/pan e modo independente (**Tocar só Click**).
- **Demo VS Integrado:** Botão **Carregar Demo VS** gera 5 faixas sincronizadas (Bateria, Baixo, Teclado Pad, Guitarra e Guia) em 120 BPM para testar tudo na hora.

## Atalhos de Teclado
- `Espaço` — Play / Pause
- `Esc` — Stop
- `T` — Tap Tempo
- `C` — Ligar / Desligar Click
- `L` — Ativar / Desativar Loop
- `Home` — Voltar ao início
