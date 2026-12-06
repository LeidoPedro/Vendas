# Registo de Vendas: publicação, instalação e manutenção

Aplicação para registar e consultar as unidades vendidas dos números 001 a 999, por data, sorteio e edição.
Funciona no telemóvel como uma aplicação instalada, sem servidor, sem contas e sem custos.

## 1. Ficheiros

```
index.html              página da aplicação
manifest.webmanifest    nome, ícones e cores para a instalação no Android
sw.js                   funcionamento sem Internet e atualizações
css/app.css             aspeto visual
js/main.js              arranque
js/ui.js                ecrãs e botões
js/store.js             regras e gravação das vendas, sorteios e edições
js/db.js                base de dados no telemóvel (IndexedDB)
js/backup.js            cópias de segurança (JSON) e exportação CSV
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

1. Toque no cabeçalho do **Registar** e crie a primeira edição (por exemplo «49/2026», com a data do sorteio).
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

## 6. Impressão de talões

No talão da venda (logo depois de guardar, ou mais tarde no Histórico), escolha 58 mm ou 80 mm e toque em **Imprimir ou guardar PDF**. Abre-se o menu de impressão do Android:

- **Impressora térmica:** precisa de aparecer nesse menu. Normalmente isso exige instalar o serviço de impressão do fabricante ou uma app como a RawBT. Teste com a sua impressora.
- **PDF:** escolha **Guardar como PDF**.

## 7. Publicar uma versão nova (só se o código for alterado)

1. Em `sw.js`, mude `VERSAO` (por exemplo de `rv-1.0.0` para `rv-1.0.1`). Em `js/ui.js`, mude `versao: '1.0.0'` para o mesmo número.
2. Envie os ficheiros alterados para o repositório (**Add file → Upload files**, por cima dos antigos).
3. No telemóvel aparece «Há uma versão nova da aplicação». Toque em **Atualizar**. **Os dados não são afetados.**

Se `VERSAO` não for alterada, o telemóvel continua a usar a versão antiga guardada.

## 8. Limitações conhecidas

- Os dados ficam apenas num dispositivo; não há sincronização entre telemóveis (de propósito).
- Não há palavra-passe na aplicação: a proteção de acesso é o bloqueio do telemóvel.
- A partilha direta do ficheiro JSON depende do Android e do Chrome. Quando não está disponível, aparece só **Guardar ficheiro**.
- O GitHub Pages é gratuito, mas é um serviço de terceiros. Se um dia deixar de estar disponível, a aplicação instalada continua a funcionar sem Internet. Para mudar de alojamento, publique os mesmos ficheiros noutro serviço estático gratuito e passe os dados com uma cópia de segurança.
- Não use navegação anónima: os dados desaparecem ao fechar a janela.
