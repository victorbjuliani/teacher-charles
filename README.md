# Teacher Charles

Teacher Charles é uma prática de inglês para o dia a dia e viagens. Em **Meu plano**, cada conversa tem uma tarefa, uma mudança de situação e uma confirmação do combinado. A pessoa pode ouvir em dois ritmos, pedir ajuda, escrever, ensaiar em voz alta ou confirmar uma transcrição. A prática guiada usa o catálogo e o avaliador do aplicativo. Na **Prática livre**, a pessoa escolhe o assunto e confirma cada envio ao professor.

O plano acompanha seis habilidades em 24 situações. O progresso distingue escuta de interação e considera a ajuda usada. Uma resposta escrita ou uma transcrição editada pode resolver a situação. A autonomia oral exige fala transcrita e confirmada sem edição ou apoio, seguida por uma nova situação em uma revisão devida. Os intervalos começam em um ou três dias e podem avançar para sete e catorze dias. Repetir com sucesso antes do prazo mantém a data da revisão. Uma falha técnica preserva o progresso. A sequência se inspira no [ensino por tarefas](https://www.teachingenglish.org.uk/professional-development/teachers/teaching-knowledge-database/t-w/tbl-task-based-learning) e nos [descritores de interação do CEFR](https://www.coe.int/en/web/common-european-framework-reference-languages/table-1-cefr-3.3-common-reference-levels-global-scale).

## Executar localmente

Use Node.js 24 com `node:sqlite` e Bash. O projeto dispensa instalação de pacotes. Execute na raiz do checkout.

```sh
node scripts/preview.mjs
```

A prévia gera o pacote e serve `http://127.0.0.1:4173/`. Passe outra porta como primeiro argumento se precisar. Para escolher a conta de teste, abra uma das rotas abaixo no navegador.

- `/__preview/conta/dona` para a conta com revisão dos registros antigos.
- `/__preview/conta/aluna` para a segunda conta, sem acesso ao legado.
- `/__preview/conta/sair` para encerrar a sessão de teste.

As duas contas são sintéticas. A prévia usa SQLite em memória, aplica as migrações do pacote e perde os dados ao encerrar o processo. A prévia só aceita conexões em loopback e deixa a transcrição e a prática livre com IA desligadas. Use a escrita e o áudio do catálogo para experimentar Meu plano. Para repetir os fluxos de IA com respostas simuladas, rode os testes.

## Configurar a instalação privada

O pacote habitual sai em `dist/`. A hospedagem precisa restringir o acesso ao site a contas autorizadas e fornecer a identidade autenticada ao Worker. Confira o acesso como pessoa convidada, sem permissão de edição, antes de liberar o uso. A configuração do servidor usa o binding D1 `DB` e as migrações em `dist/.openai/drizzle/`. `CHARLES_OWNER_ID` é a identidade da conta que pode revisar os registros antigos do navegador original.

Os serviços começam desativados. No ambiente privado, o operador cadastra `ANTHROPIC_API_KEY` e `OPENAI_API_KEY` como segredos do servidor. Cada modalidade exige sua configuração, cotas válidas e a migração `0001_reservas_ia` aplicada. Uma configuração ausente ou inválida mantém só aquela modalidade desligada.

| Variável JSON | Campos |
| --- | --- |
| `CHARLES_IA_LIMITES` | `diarioConta`, `diarioGlobal`, `vitalicioConta`, `vitalicioGlobal` e `porMinuto`. |
| `CHARLES_PRATICA` | `modelo` igual a `claude-sonnet-5-6`, `reserva` de pelo menos `130000`, `processador` igual a `Anthropic`, `finalidade`, `retencao` e `versaoAviso`. |
| `CHARLES_TRANSCRICAO` | `modelo` igual a `gpt-transcribe`, `reserva` de pelo menos `4500`, `processador` igual a `OpenAI`, `finalidade`, `retencao` e `versaoAviso`. |
| `CHARLES_PRONUNCIA` | `modelo` igual a `gpt-6.3-astra`, `reserva` de pelo menos `65000`, `processador` igual a `OpenAI`, `finalidade`, `retencao`, `versaoAviso` diferente da transcrição e `modo` igual a `piloto` ou `ativo`. Depende de `CHARLES_TRANSCRICAO` válida. |

Tetos e reservas usam milionésimos de dólar, em inteiros. O máximo permitido pelo aplicativo é `2000000` (US$ 2). O teto vitalício soma as três modalidades e persiste após a virada do dia. `porMinuto` aceita de 1 a 60 envios por janela móvel para o conjunto das contas. O Worker reserva a cota antes de chamar o provedor, inclusive quando a resposta se perde ou falha. Repetir o identificador de um envio já recebido não consome outra reserva. As reservas são limites preventivos do aplicativo. A fatura é calculada pelo provedor.

Preencha a retenção conforme as condições do projeto com cada provedor e atualize `versaoAviso` quando mudar o aviso. Pedir ao provedor que não guarde a resposta deixa de fora os registros de segurança que ele pode manter. A presença da chave por si só não confirma saldo ou acesso ao modelo. Confira os termos efetivos do ambiente. [Retenção na API da OpenAI](https://developers.openai.com/api/docs/guides/your-data) · [Retenção em respostas estruturadas da Anthropic](https://platform.claude.com/docs/en/build-with-claude/structured-outputs)

### Ligar por etapas

1. Publique sem nenhuma variável de serviço. O plano, a escrita e o ensaio local já funcionam.
2. Cadastre `CHARLES_IA_LIMITES` com um teto baixo, a chave e a configuração de uma modalidade. Confira o aviso e um envio de exemplo antes de cadastrar a próxima.
3. Para a análise de clareza, comece com `modo` igual a `piloto`. Ela só aparece em `/ensaio.html`, no [pacote de piloto](#pacote-de-piloto), com áudio sintético.
4. Depois de conferir as respostas do piloto, publique o pacote habitual e troque `modo` para `ativo`. No pacote habitual, `piloto` deixa a análise desligada e a transcrição simples continua disponível.

### Desligar

Remova a variável da modalidade. As telas passam a oferecer a alternativa: escrever no lugar de transcrever, e as conversas do plano no lugar da prática livre. Remover `CHARLES_TRANSCRICAO` desliga também a análise de clareza. Remover `CHARLES_IA_LIMITES` desliga as três. Os dados da conta e as reservas já feitas continuam no banco.

## Voz, dados e falhas

- O ensaio fica em memória no aparelho. A pessoa pode ouvir, refazer ou descartar. O microfone para ao encerrar ou ocultar a página. Para transcrever, a pessoa lê o aviso e confirma o envio de até 30 segundos de áudio à OpenAI. Em seguida pode conferir, editar ou descartar o texto.
- Quando a análise de clareza está ligada, a pessoa escolhe entre só transcrever e transcrever com a análise. Cada opção tem seu aviso e faz um único envio. A análise aponta uma dúvida de entendimento ou um som para praticar, sem nota e sem avaliar sotaque. A dica aparece no fim da conversa, some ao sair e fica fora da conta e do que vai ao professor. Se a análise falhar antes de o envio ser aceito, dá para tentar de novo, só transcrever ou escrever. Depois que o envio é aceito, a mesma gravação não é enviada de novo: é preciso regravar ou escrever.
- Na prática livre, a Anthropic recebe o tema ou a mensagem confirmada e o contexto da rodada, com até seis pares de falas. Depois da sexta resposta, é possível conferir um resumo e iniciar outra rodada. O aplicativo lê a resposta com uma voz inglesa local quando disponível. Pode-se desistir de qualquer novo envio.
- **Conta e privacidade** permite baixar em JSON as preferências, pausas, evidências do plano, frases escolhidas e o tema guardado. Permite também excluir os dados da conta após confirmação. Áudio, transcrição bruta e diálogo completo ficam fora dos dados da conta e dos logs do aplicativo. O servidor mantém metadados das reservas de IA, sem o conteúdo enviado. A exportação serve para consulta. A revisão do legado é uma função separada, disponível uma vez à conta proprietária no navegador de origem.
- Sem microfone ou transcrição, a alternativa é escrever. Se o áudio falhar, é possível tentar outra vez ou ler. Se o professor estiver indisponível ou atingir o limite de envios, Meu plano continua disponível com os áudios, a escrita e o ensaio local.
- O prazo do Worker para chamar o provedor e ler sua resposta é de 20 segundos. A interface pode indicar demora, limite, falha ou sessão encerrada. Em falha de salvamento, siga **Tentar de novo**. O aplicativo só confirma a escrita após receber resposta do servidor. Com a sessão expirada, entre novamente e confira o que ficou salvo na conta. O uso regular exige conexão.

## Pacote de piloto

Gere o pacote de teste em um checkout separado com `dist/` próprio. A compilação opcional substitui o pacote nesse diretório.

```sh
bash scripts/build-piloto.sh
node scripts/validate-artifact.mjs
node --input-type=module -e 'import { criarPreview } from "./scripts/preview.mjs"; console.log((await criarPreview()).url)'
```

O último comando serve o pacote já gerado com as contas locais de teste e os serviços desligados. `node scripts/preview.mjs` recompila o pacote habitual, que exclui as páginas de piloto.

Abra primeiro `/__preview/conta/dona` para entrar. Na variante de teste, `/verificar.html` mostra o aviso e oferece um envio sintético por modalidade. `/ensaio.html` usa a interface do aplicativo com amostras sintéticas, silêncio e recusa simulada. A rota exige uma sessão, bloqueia o microfone físico e guarda preferências e progresso em memória da página. Se os serviços estiverem ativos em uma hospedagem privada, os envios confirmados passam pelo Worker e consomem cota. Use o pacote de piloto apenas em ambiente isolado de teste.

## Voltar à versão anterior

Os dados gravados precisam ser aceitos pela versão que volta. As pausas e o progresso têm dois campos opcionais, `versao` e `ensaiou`. Uma versão que não os conhece lê a conta e responde 400 ao salvar. As migrações são `0000_contas` e `0001_reservas_ia`. A dica de fala não é gravada.

A prévia local perde os dados ao encerrar. Faça este ensaio em uma instalação privada isolada, com base própria, duas contas sintéticas e os serviços desligados.

1. Separe os pacotes da versão candidata e da anterior e publique a candidata.
2. Pause uma conversa depois de concluir um ensaio e encerre outra sem confirmar a fala. Guarde uma frase e baixe a exportação. Confira `ensaiou` na pausa e no progresso. Grave outros dados na segunda conta.
3. Publique a versão anterior sobre a mesma base. Retome a pausa, mude uma preferência e apague os dados dessa conta. Se um salvamento retornar 400, interrompa e escolha uma versão compatível.
4. Publique de novo a candidata. A conta apagada continua vazia, os registros antigos não voltam a ser oferecidos e os dados da segunda conta permanecem.

Em uma volta real, preserve a base vigente. Uma cópia antiga pode trazer de volta dados já apagados ou esquecer reservas de IA. Se for preciso restaurar um backup, mantenha os serviços desligados até reconciliar as exclusões e as reservas.

## Verificar

```sh
node --test test/*.test.mjs
bash scripts/build.sh
node scripts/validate-artifact.mjs
```

A suíte usa dados sintéticos e respostas simuladas para os provedores. Para rodar só a prova do pacote, use `node --test test/aceite-*.test.mjs`. Ela gera os pacotes habitual e de piloto em pastas temporárias e usa o Worker, as migrações e as telas que eles entregam.

[Validação](docs/VALIDACAO.md) lista cada requisito com a prova, o resultado e o alcance. [Conferir no aparelho](docs/APARELHO.md) traz o roteiro para um celular Android com Chrome, que a prova automatizada não substitui.

Arte, imagens e fontes locais estão descritas nas [referências de arte](arte.md).
