# Registo de Vendas: publicação, instalação e manutenção

Aplicação para registar e consultar as unidades vendidas dos números 001 a 999, por data da venda, tipo de sorteio e data do sorteio.
Funciona no telemóvel como uma aplicação instalada, sem servidor, sem contas e sem custos.

## 1. Ficheiros

```
index.html              página da aplicação
manifest.webmanifest    nome, ícones e cores para a instalação no Android
sw.js                   funcionamento sem Internet e atualizações
css/app.css             aspeto visual
js/main.js              arranque
js/ui.js                ecrãs e botões
js/store.js             regras e gravação das vendas e dos sorteios
js/db.js                base de dados no telemóvel (IndexedDB)
js/backup.js            cópias de segurança (JSON) e exportação CSV
js/talao.js             talão de 58 mm e impressão pelo RawBT
js/rascunho.js          rascunho da venda ou correção em curso, um por janela
js/util.js              datas e validações
icons/                  ícones da aplicação
```

Não há bibliotecas externas nem tipos de letra descarregados da Internet.

## 2. Publicar no GitHub Pages (gratuito, uma única vez)

Repositório: https://github.com/LeidoPedro/Vendas (tem de ser **Public** para o GitHub Pages gratuito).

Faça estes passos num computador, com o Chrome.

1. Extraia o ZIP para uma pasta do computador. Dentro dela estão os ficheiros `index.html`, `sw.js`, `manifest.webmanifest`, `LEIA-ME.md` e as pastas `css`, `js` e `icons`.
2. Na página do repositório, escolha **Add file → Upload files** (ou **uploading an existing file**, se o repositório estiver vazio). Arraste para lá **o conteúdo** dessa pasta, com as três pastas incluídas. O `index.html` tem de ficar na raiz do repositório, não dentro de outra pasta. Toque em **Commit changes**.
3. Vá a **Settings → Pages**. Em *Source* escolha **Deploy from a branch**, depois **main** e **/ (root)**, e toque em **Save**.
4. Ao fim de 1 a 2 minutos, a aplicação fica disponível em:
   `https://leidopedro.github.io/Vendas/`

**Importante: mantenha sempre o mesmo endereço.** O Android associa os dados ao endereço. Se mudar o nome de utilizador, o nome do repositório (`Vendas`) ou o alojamento, a aplicação abre vazia e os dados só passam para lá através de uma cópia de segurança.

O repositório é público: qualquer pessoa pode ver o **código**, mas **nenhum dado de vendas** vai para o GitHub. Os dados ficam apenas no telemóvel.

## 3. Instalar no Android

1. No telemóvel, abra o endereço acima no **Chrome**.
2. Toque no menu **⋮** e escolha **Instalar aplicação** (ou **Adicionar ao ecrã principal**). Também pode usar o botão **Mais → Aplicação → Instalar aplicação**.
3. A partir daí, abra **sempre pelo ícone «Vendas»** no ecrã principal.
4. Depois da primeira abertura, a aplicação funciona sem Internet.
5. Em **Mais → Aplicação** vê se o Chrome concedeu o «armazenamento persistente». O resultado mostrado é o real. Se não for concedido, a aplicação funciona na mesma, mas as cópias de segurança são ainda mais importantes.

## 4. Primeiros passos

1. Toque no cabeçalho do **Registar**, escolha o tipo de sorteio e a **data do sorteio** e toque em **Usar nesta venda**. A data do sorteio é sempre escolhida por si: a aplicação pode sugerir datas já usadas, mas nunca a escolhe sozinha. A escolha mantém-se para as vendas seguintes desse dia.
2. Registe as vendas: número, unidades, **Adicionar** e, no fim, **Guardar venda**.
3. Faça uma cópia de segurança logo no primeiro dia.

## 5. Cópias de segurança (essencial)

Os dados existem **apenas neste telemóvel**. Não há cópia automática na cloud.
Perde os dados se limpar os dados do Chrome, desinstalar a aplicação, ou se o telemóvel se avariar ou for substituído, **a menos que tenha uma cópia de segurança**.

- **Fazer uma cópia:** Mais → Cópias de segurança → **Guardar ficheiro** (ou **Partilhar cópia**, quando o telemóvel o permitir). O ficheiro chama-se `registo-vendas-copia-AAAA-MM-DD-HHMM.json` e fica nas Transferências. **Envie-o para fora do telemóvel**: Google Drive, o seu email ou um computador.
- **Quando:** pelo menos uma vez por semana, e sempre antes de mudar de telemóvel ou limpar dados. O Início e o Mais avisam quando a última cópia é antiga.
- **Recuperar:** Mais → Cópias de segurança → **Escolher ficheiro de cópia…**. A aplicação mostra o conteúdo antes de alterar qualquer coisa. Depois escolha uma de duas opções:
  - **Juntar aos dados atuais:** acrescenta o que falta e não duplica vendas.
  - **Substituir todos os dados:** antes de substituir, a aplicação guarda automaticamente uma cópia dos dados atuais.
- **Mudar de telemóvel:** no telemóvel antigo, faça **Guardar ficheiro** e envie o ficheiro para o novo. No novo, instale a aplicação, abra Cópias de segurança e escolha **Substituir todos os dados**.

**CSV:** serve para consultar os dados no Excel ou no Google Sheets, não para recuperar dados. Ao abrir no Excel com duplo clique, os zeros à esquerda podem desaparecer (007 passa a 7). Para os manter, use **Dados → De Texto/CSV** e defina a coluna «Número» como texto.

## 6. Impressão de talões (58 mm, RawBT)

A aplicação imprime talões em papel térmico de **58 mm** na impressora **Go Infinity RPP02N** (Bluetooth), através da app gratuita **RawBT**.

**Preparar (uma vez):**
1. Ligue a impressora e emparelhe-a em **Definições → Bluetooth** do telemóvel (PIN habitual: `0000` ou `1234`).
2. Instale o **RawBT** a partir da Play Store.
3. No RawBT, escolha a ligação **Bluetooth**, a impressora **RPP02N**, o controlador **ESC/POS** e o papel **58 mm**.

**Imprimir:** abra o talão (botão **Talão** logo depois de guardar a venda, ou **Ver talão** no Histórico) e toque **uma vez** em **Imprimir (RawBT)**. O botão fica bloqueado 5 segundos para evitar talões repetidos.

**O talão mostra:**
- o nome do sorteio da venda;
- o **número do talão** (TALÃO N.º 1, 2, 3…), dado ao guardar a venda. A numeração é própria de cada sorteio (tipo + data) e começa em 1. O número nunca muda: uma reimpressão ou uma correção mantém-no, e o número de uma venda anulada não volta a ser usado;
- a **DATA DO SORTEIO** associada à venda (DD-MM-AAAA);
- a **DATA DE REGISTO** e a hora do registo original da venda (DD-MM-AAAA e HH:MM). Um talão reimpresso mais tarde mantém sempre as datas e a hora originais;
- os números, as unidades e o valor de cada número;
- o resumo: NÚMEROS (quantos números diferentes), UNIDADES e MONTANTE.

O valor é calculado ao imprimir, a **0,50 € por unidade** em todas as lotarias. Os valores não são guardados nos dados da aplicação nem aparecem no CSV ou nas estatísticas.

**Vendas anuladas** não imprimem talão. Continuam no Histórico, com todas as funções de consulta e a possibilidade de reativar.

**Correções:** numa correção podem mudar-se os números, as unidades e a data da venda, mas não o sorteio (tipo ou data). Para mudar o sorteio, anule a venda e registe uma nova no sorteio correto (recebe o número de talão seguinte desse sorteio).

**Consulta de vendas por sorteio** (em **Mais**, só para controlo interno, não aparece nos talões): para o sorteio escolhido, mostra quantos números foram vendidos com 1 unidade, com 2 unidades e com 3 ou mais, as unidades e o valor de cada grupo, e os totais. O mesmo número em vários talões do mesmo sorteio soma as unidades e conta uma só vez. Contam apenas as vendas válidas, com as correções feitas.

**Alternativa:** **Imprimir ou guardar PDF** abre o menu de impressão do Android (por exemplo, para **Guardar como PDF**).

**Se não imprimir:**
- Se o Chrome abrir a Play Store, o RawBT não está instalado.
- Se o RawBT abrir mas não imprimir, confirme no RawBT que a impressora está selecionada e ligada, e que tem bateria.
- Se o € ou os acentos saírem trocados, a impressora não está na tabela de caracteres CP858: desligue e volte a ligar a impressora e imprima de novo.

**Detalhe técnico:** cada talão começa com `ESC @`, `FS .` (desliga o modo chinês), `ESC t 19` (tabela CP858, com € e acentos) e a letra normal (32 colunas, 384 pontos). Esta configuração foi validada na RPP02N.

## 7. Publicar uma versão nova (só se o código for alterado)

**Qualquer alteração no ramo `main` publica a aplicação de imediato.** Por isso, o trabalho faz-se noutro ramo e só passa para `main` depois de testado e aprovado. O processo completo e os testes automáticos estão em `_desenvolvimento/PROCESSO.md`, pasta que não aparece no site.

1. Num ramo separado, altere o código e mude o número da versão em dois sítios: `VERSAO` em `sw.js` (por exemplo `rv-1.3.1`) e `versao` em `js/ui.js` (`1.3.1`).
2. Confirme que todos os testes passam e reveja o ZIP da versão.
3. Depois da aprovação, integre o ramo em `main` com um *pull request*. Não envie ficheiros soltos para `main`: pode ficar publicada uma mistura de versões.
4. No telemóvel aparece «Há uma versão nova da aplicação». Se tiver uma venda em curso, guarde-a primeiro. Toque em **Atualizar**. **Os dados não são afetados.**

Se `VERSAO` não for alterada, o telemóvel continua a usar a versão antiga guardada.

## 8. Limitações conhecidas

- Os dados ficam apenas num dispositivo; não há sincronização entre telemóveis (de propósito).
- Não há palavra-passe na aplicação: a proteção de acesso é o bloqueio do telemóvel.
- A partilha direta do ficheiro JSON depende do Android e do Chrome. Quando não está disponível, aparece só **Guardar ficheiro**.
- O GitHub Pages é gratuito, mas é um serviço de terceiros. Se um dia deixar de estar disponível, a aplicação instalada continua a funcionar sem Internet. Para mudar de alojamento, publique os mesmos ficheiros noutro serviço estático gratuito e passe os dados com uma cópia de segurança.
- Os rascunhos do Registar não entram nas cópias de segurança: guarde ou descarte a venda em curso antes de mudar de telemóvel.
- Não use navegação anónima: os dados desaparecem ao fechar a janela.

## 9. Alterações

**1.3.1** (correções no ecrã Registar; a base de dados, as cópias de segurança, a numeração e o talão não mudam)
- A data da venda escolhida mantém-se ao reabrir a aplicação, com um aviso quando não é a de hoje. Antes, passava para a de hoje sem aviso.
- Ao trocar o número, as unidades já escritas são limpas. Antes, juntavam-se às novas (5 e 5 dava 55).
- Um número incompleto impede a gravação e é indicado o que falta. Antes, podia ser descartado sem aviso.
- Com a aplicação aberta em duas janelas, se a mesma venda em curso já tiver sido guardada na outra com um conteúdo diferente, a aplicação pergunta antes de gravar.
- «Desfazer» repõe a linha removida sem alterar outra.
- Tocar numa linha da lista já não descarta o número que estava a ser escrito.
- Enquanto houver unidades por confirmar numa linha em alteração, não é possível mudar de linha nem para o campo «Número». A aplicação pede para tocar em **Atualizar** ou em **Cancelar alteração** (botão novo).
- A venda ou a correção em curso é guardada a cada toque, incluindo o número e as unidades por confirmar, e volta ao ecrã quando a aplicação reabre ou é atualizada. Aparece «Rascunho recuperado», com o botão **Descartar**. Um rascunho nunca é uma venda: o código e o número do talão só são atribuídos ao guardar.
- Um rascunho de outro dia mantém a data da venda e o sorteio, que têm de ser confirmados antes de guardar.
- Cada janela tem o seu rascunho. Se ficarem vários por recuperar, a aplicação mostra a lista.
- Descartar uma venda em curso ou uma correção com alterações pede confirmação.
- Se uma venda for alterada noutra janela durante uma correção, a aplicação mostra as diferenças e pergunta antes de gravar.
- **Substituir todos os dados** fica impedido enquanto houver uma edição em curso, nesta ou noutra janela.
