# Oficina de Prompts

App web para transformar pedidos de criação e edição de aplicativos em prompts JSON editáveis. A conversão acontece no navegador e o rascunho fica salvo localmente.

## Rodar localmente

Com Python 3 instalado, execute na raiz do repositório:

```sh
python3 -m http.server 8000 --bind 127.0.0.1 --directory dist
```

Abra [http://127.0.0.1:8000](http://127.0.0.1:8000). A pasta `dist/` pode ser servida por qualquer hospedagem estática. O app pronto dispensa instalação de dependências e chaves de API.

## Usar o app

1. Escolha o tipo de tarefa. **Criar funcionalidade** orienta o preenchimento de público, necessidade, fluxo e escopo. **Refatorar** pede escopo, comportamento a preservar e verificação de regressão. Para **Corrigir bug**, informe como reproduzi-lo e os comportamentos atual e esperado.
2. Ative **Enxugar texto**, gere o JSON e confira as alterações em **Revisar cortes**. O app aplica regras locais para reduzir expressões redundantes em português.
3. Compare as estimativas do pedido original, do JSON sem cortes e do JSON atual. O percentual usa o JSON sem cortes como base. Você pode editar, copiar, baixar ou compactar o JSON.
4. Antes de copiar, confira os avisos sobre campos ausentes, mudanças no escopo da funcionalidade ou no comportamento a preservar, e mudanças em caminhos, números, limites ou negações. A revisão usa regras locais e permite copiar depois de conferir os avisos.

Para reutilizar informações do time, abra **Novo perfil**, salve a stack, as convenções e os comandos de teste, e marque os campos que quer incluir antes de gerar o JSON. Cada perfil guarda sua própria seleção neste navegador. Os comandos entram como texto no bloco `projeto` e são preservados no modo enxuto.

Use **Exportar JSON** para baixar o perfil selecionado ou todos os perfis e compartilhar o arquivo `oficina-perfis.json`. Quem receber pode abri-lo em **Importar JSON**. O arquivo leva os campos salvos e a seleção de cada perfil. Perfis idênticos são ignorados, e conflitos de nome são resolvidos com um sufixo sem sobrescrever os perfis existentes.

Em **Histórico**, filtre as gerações por perfil de projeto e tipo de tarefa. **Reabrir** restaura o pedido, o JSON e os campos do perfil usados naquela geração. **Gerar JSON** cria uma nova entrada. Para trocar os dados arquivados pelos do seletor de perfis, use **Usar perfil atual**. O histórico é local e cada entrada pode ser excluída pelo menu.

A contagem OpenAI usa `o200k_base` no navegador. A contagem Claude usa uma heurística por palavras e símbolos. Ambas medem o texto exibido, sem o contexto adicional de uma conversa ou integração.

## Estrutura

- `dist/index.html` e `dist/style.css` contêm a interface.
- `dist/converter.js` contém as regras de conversão e os cortes.
- `dist/app.js` gerencia o editor, o rascunho e a exportação.
- `dist/review.js` verifica os campos e compara trechos sensíveis com o JSON sem cortes.
- `dist/project-profiles.js` gerencia os perfis e o armazenamento local.
- `dist/project-profile-file.js` valida e combina os perfis dos arquivos JSON.
- `dist/prompt-history.js` guarda as gerações no IndexedDB e oferece filtros e reabertura.
- `dist/comparison.js` e `dist/token-worker.js` calculam e exibem a comparação.

## Licença

O projeto usa a [licença MIT](LICENSE). A distribuição local do [gpt-tokenizer](https://github.com/niieani/gpt-tokenizer) inclui a [licença original](dist/vendor/gpt-tokenizer.LICENSE).
