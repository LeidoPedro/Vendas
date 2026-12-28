# Desenvolvimento, testes e publicação

Esta pasta não faz parte da aplicação. O GitHub Pages ignora as pastas começadas por `_`, por isso nada daqui aparece no site.

## Regra principal

O ramo `main` é a versão publicada: **qualquer alteração em `main` publica a aplicação de imediato**. O desenvolvimento faz-se sempre noutro ramo, e só passa para `main` com a aprovação explícita do Pedro.

## Etapas

1. **Plano.** Análise do código, ficheiros afetados, impacto nos dados e proposta. Espera por aprovação.
2. **Ramo próprio.** Cada fase tem o seu ramo. Enviar um ramo que não seja `main` corre os testes no GitHub e não publica nada.
3. **Teste antes da correção.** Cada defeito tem um teste que o demonstra antes de o código ser corrigido.
4. **Testes automáticos.** Têm de passar todos, sem repetições.
5. **Nova versão.** Mudar `VERSAO` em `sw.js` e `versao` em `js/ui.js` para o mesmo número, e descrever as alterações no `LEIA-ME.md`.
6. **Entrega para revisão.** Lista de ficheiros alterados, resultados dos testes e ZIP:
   `git archive --format=zip -o Vendas-vX.Y.Z.zip HEAD index.html manifest.webmanifest sw.js LEIA-ME.md css js icons`
7. **Testes físicos.** No telemóvel e na impressora, quando a alteração os afete (lista abaixo). Só contam se forem mesmo feitos.
8. **Aprovação.** O Pedro aprova por escrito aquela versão. Uma aprovação não serve para a versão seguinte.
9. **Publicação.** Pedido de integração para `main`. Deixa de se usar «Add file → Upload files» em `main`: o envio por partes pode publicar uma mistura de versões.
10. **Depois de publicar.** Confirmar a versão no telemóvel e acrescentar o commit publicado a `PUBLICADAS`, em `testes/apoio/versoes.js`. A partir daí, a passagem dessa versão para a seguinte também é testada.

Se uma versão publicada tiver um problema, publica-se uma versão nova, com número superior e o código anterior. Nunca se volta a um número de versão antigo.

### Proteção de `main` (a configurar uma vez, pelo Pedro)

Sem esta proteção, a separação depende só de se cumprir a regra. Em **Settings → Rules → Rulesets → New branch ruleset**: aplicar ao ramo `main` e ativar *Require a pull request before merging* (com 0 aprovações obrigatórias, porque o GitHub não deixa ninguém aprovar o seu próprio pedido), *Require status checks to pass* (`testes`) e *Block force pushes*.

## Correr os testes

É preciso o Node.js 20 ou superior e um clone completo do repositório (um ZIP não serve: as versões antigas são lidas do histórico do Git).

```
cd _desenvolvimento
npm ci
npx playwright install chromium
npm test
```

As versões das ferramentas estão fixadas em `package-lock.json`. A data, o fuso horário e os dados são fixos, e cada teste usa um servidor e uma base de dados próprios. Nenhum teste acede ao site publicado nem a dados reais.

## O que os testes cobrem

| Ficheiro | Conteúdo |
|---|---|
| `1-vendas.spec.js` | Registo, correção, anulação, reativação, totais, estatísticas, consulta por sorteio, largura em telemóvel, defeitos 1, 2, 3, 6, 7, 9 e 10 (corrigidos na 1.3.1) |
| `2-taloes.spec.js` | Numeração, duas janelas, conteúdo do talão, ESC/POS, CP858 |
| `3-copias.spec.js` | Guardar, substituir, juntar, ficheiros inválidos, CSV, defeitos 4, 5 e 8 |
| `4-transicoes.spec.js` | Passagem real de cada versão publicada para a que está em desenvolvimento, cópias antigas, venda em curso ao atualizar, funcionamento offline |
| `6-rascunho.spec.js` | Edição em curso (defeito 11, corrigido na 1.3.1): recuperar, confirmar noutro dia, descartar, duas janelas, falhas de escrita, navegador terminado à força, rascunhos da 1.3.0 |
| `5-publicacao.spec.js` | Coerência entre ficheiros e número de versão |

### Defeitos conhecidos

Os testes com «defeito N» no nome descrevem o resultado correto e o resultado errado que a versão atual dá. Faltam corrigir os defeitos 4, 5 e 8.

- `npm test` passa enquanto o defeito se mantiver tal como descrito. **Passar aqui significa «defeito confirmado», não «funciona bem».**
- `npm run test:rigoroso` exige já o resultado correto e, por isso, reprova enquanto houver defeitos por corrigir.
- Quando um defeito é corrigido, `npm test` reprova até o teste passar a exigir o resultado correto.

## O que os testes não cobrem

Correm no Chromium, num computador. Não provam nada sobre:

- instalação, atualização e fecho da aplicação pelo Android;
- armazenamento persistente e partilha de ficheiros no telemóvel;
- receção do talão pelo RawBT, ligação Bluetooth e resultado no papel (acentos, €, largura, talões longos).

### Lista para o teste físico

Registar: data, telemóvel, versão do Android, versão da aplicação e resultado de cada ponto.

1. Fazer uma cópia de segurança e confirmar que o ficheiro abre fora do telemóvel.
2. Atualizar a partir da versão anterior e confirmar as vendas e os números de talão.
3. Abrir em modo de avião.
4. Registar, corrigir, anular e reativar uma venda de teste.
5. Imprimir um talão com € e acentos, e um talão com muitos números.
6. Reimprimir e confirmar que o número, a data e a hora são os mesmos.
