"use strict";

const byId = id => document.getElementById(id);
const fields = ["prompt", "context", "requirements", "constraints", "acceptance", "delivery"];
const allFields = [...fields, ...taskFields.map(({ id }) => id)];
const draftKey = "oficina-prompts-v1";
const output = byId("result");
const preview = byId("highlight");
const compact = byId("compact");
const shorten = byId("shorten");
let lastGeneration = null;
let historyProject = null;
const number = new Intl.NumberFormat("pt-BR");
const selected = name => document.querySelector(`input[name="${name}"]:checked`).value;
const openaiSource = ["OpenAI", "https://developers.openai.com/api/docs/guides/reasoning-best-practices"];
const claudeSource = ["Anthropic", "https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/claude-prompting-best-practices"];

function readInput() {
  return { mode: selected("mode"), ...Object.fromEntries(allFields.map(id => [id, byId(id).value])), project: historyProject?.fields ?? selectedProjectFields() };
}

function editorDraft() {
  return {
    ...Object.fromEntries(allFields.map(id => [id, byId(id).value])),
    mode: selected("mode"), profile: selected("profile"), compact: compact.checked, shorten: shorten.checked,
    result: output.value, lastGeneration, historyProject,
  };
}

function save() {
  try {
    localStorage.setItem(draftKey, JSON.stringify(editorDraft()));
  } catch {
    // The editor also works with browser storage disabled.
  }
}

function selectRadio(name, value) {
  for (const radio of document.querySelectorAll(`input[name="${name}"]`)) {
    if (radio.value === value) radio.checked = true;
  }
}

function applyEditorDraft(draft, keepOtherTasks = false) {
  selectRadio("mode", draft.mode);
  for (const id of allFields) {
    if (!keepOtherTasks || Object.hasOwn(draft, id)) byId(id).value = typeof draft[id] === "string" ? draft[id] : "";
  }
  const guided = taskTemplate(draft.mode).fields.length > 0;
  byId("details").open = fields.slice(1).some(id => byId(id).value && (id !== "acceptance" || !guided));
  selectRadio("profile", draft.profile);
  compact.checked = draft.compact === true;
  shorten.checked = draft.shorten !== false;
  lastGeneration = draft.lastGeneration ?? null;
  historyProject = draft.historyProject ?? null;
  output.value = typeof draft.result === "string" ? draft.result : "";
  output.scrollTop = output.scrollLeft = 0;
}

function restore() {
  try {
    const draft = JSON.parse(localStorage.getItem(draftKey));
    if (draft) applyEditorDraft(draft);
  } catch {
    // A missing or unreadable draft does not prevent a new one.
  }
}

function updateProjectSource() {
  byId("live-project").hidden = Boolean(historyProject);
  byId("history-project").hidden = !historyProject;
  byId("history-project-name").textContent = historyProject?.name ?? "";
}

function updateTaskForm() {
  const mode = selected("mode");
  const template = taskTemplate(mode);
  const guided = template.fields.length > 0;
  for (const group of document.querySelectorAll("[data-task-fields]")) {
    group.hidden = group.dataset.taskFields !== mode;
  }
  document.querySelector('label[for="prompt"]').textContent = template.label ?? "O que você quer que a IA faça?";
  byId("prompt").placeholder = template.placeholder ?? "Ex.: Adicione busca por nome à lista de produtos. Preserve os filtros existentes.";
  byId("acceptance-optional").hidden = guided;
  if (guided) byId("task-acceptance").append(byId("acceptance-field"));
  else document.querySelector('label[for="delivery"]').before(byId("acceptance-field"));
}

const guides = {
  universal: {
    title: "Separe contexto e instruções",
    tip: "Use campos distintos para objetivo, restrições e entrega. Você também pode colar texto com rótulos como “Contexto:” e “Requisitos:”.",
    links: [openaiSource, claudeSource],
  },
  openai: {
    title: "OpenAI · Instruções diretas",
    tip: "Declare o resultado e as restrições em poucas palavras. Para modelos de raciocínio, dispense pedidos de raciocínio passo a passo.",
    links: [openaiSource],
  },
  claude: {
    title: "Claude · Contexto e entrega",
    tip: "Dê contexto quando ele orientar uma decisão e explicite o formato da entrega. Em prompts longos, tags XML podem delimitar documentos e exemplos.",
    links: [claudeSource],
  },
};

function updateGuide() {
  const { title, tip, links } = guides[selected("profile")];
  const heading = document.createElement("h3");
  heading.textContent = title;
  const paragraph = document.createElement("p");
  paragraph.textContent = tip;
  const sources = links.map(([name, url]) => {
    const link = document.createElement("a");
    link.href = url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = `Guia ${name}`;
    return link;
  });
  byId("profile-guide").replaceChildren(heading, paragraph, ...sources);
}

function validObject() {
  try {
    const value = JSON.parse(output.value);
    return value && typeof value === "object" && !Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
}

function syncScroll() {
  preview.scrollTop = output.scrollTop;
  preview.scrollLeft = output.scrollLeft;
}

function paintJson() {
  const tokens = /"(?:\\[\s\S]|[^"\\])*"(?=\s*:)|"(?:\\[\s\S]|[^"\\])*"|\b(?:true|false|null)\b/gu;
  const fragment = document.createDocumentFragment();
  let start = 0;
  for (const match of output.value.matchAll(tokens)) {
    fragment.append(output.value.slice(start, match.index));
    const span = document.createElement("span");
    span.textContent = match[0];
    const end = match.index + match[0].length;
    span.className = match[0].startsWith('"') ? (/^\s*:/u.test(output.value.slice(end)) ? "key" : "string") : "literal";
    fragment.append(span);
    start = end;
  }
  fragment.append(output.value.slice(start), "\n");
  preview.replaceChildren(fragment);
  syncScroll();
}

function updateOutput() {
  const value = validObject();
  const hasOutput = Boolean(output.value.trim());
  byId("copy").disabled = byId("download").disabled = !value;
  compact.disabled = hasOutput && !value;
  const size = [...output.value].length;
  byId("metrics").textContent = value
    ? `JSON válido · ${number.format(size)} caracteres`
    : hasOutput ? "JSON inválido" : "Nenhum JSON gerado";
  paintJson();
  document.dispatchEvent(new Event("prompt-output-updated"));
}

function message(text) {
  byId("status").textContent = text;
}

function generate() {
  const input = readInput();
  const value = convertPrompt(input);
  if (!value) {
    message(input.prompt.trim() ? "Inclua o objetivo da tarefa em Seu pedido." : "Escreva um pedido para gerar o JSON.");
    byId("prompt").focus();
    return;
  }
  const { revised, cuts } = shorten.checked ? shortenPrompt(value) : { revised: value, cuts: [] };
  lastGeneration = { original: originalText(input), full: value, cuts };
  output.value = JSON.stringify(revised, null, compact.checked ? 0 : 2);
  output.scrollTop = output.scrollLeft = 0;
  updateOutput();
  save();
  if (cuts.length) {
    message(cuts.length === 1 ? "JSON gerado com 1 corte. Revise a mudança abaixo." : `JSON gerado com ${cuts.length} cortes. Revise as mudanças abaixo.`);
  } else {
    message(shorten.checked ? "JSON gerado. Nenhum trecho candidato a corte foi encontrado." : "JSON gerado. Você pode editar antes de copiar.");
  }
  const generation = lastGeneration;
  const draft = editorDraft();
  const usedFields = new Set(taskTemplate(input.mode).fields.map(({ id }) => id));
  for (const { id } of taskFields) {
    if (!usedFields.has(id)) delete draft[id];
  }
  delete draft.historyProject;
  savePromptHistory(draft, historyProject ?? selectedProjectSnapshot()).catch(() => {
    if (lastGeneration === generation) message("JSON gerado. O navegador não conseguiu salvá-lo no histórico.");
  });
}

const examples = {
  criar: {
    prompt: "Crie um app web pessoal para registrar despesas mensais.",
    context: "O app deve funcionar no navegador.",
    requirements: "Permitir cadastrar, editar e excluir despesas. Mostrar o total do mês.",
    constraints: "Armazenar os lançamentos no próprio navegador.",
    acceptance: "O total é atualizado após cada alteração e os lançamentos persistem ao recarregar.",
    delivery: "Resuma a implementação e explique como abrir o app.",
  },
  editar: {
    prompt: "Por favor, adicione busca por nome à lista de produtos.",
    context: "A lista já tem filtros de categoria.",
    requirements: "Filtre enquanto a pessoa digita e ignore diferenças entre maiúsculas e minúsculas.",
    constraints: "Preserve os filtros de categoria e combine-os com a busca.",
    acceptance: "Ao apagar a busca, a lista volta a mostrar os produtos da categoria selecionada.",
    delivery: "Resuma a mudança e os testes executados.",
  },
  corrigir: {
    prompt: "Corrija o erro que limpa o filtro de categoria ao apagar a busca por produtos.",
    reproduction: "Abra a lista de produtos, selecione uma categoria, busque por um nome e apague o texto da busca.",
    actual: "Ao limpar a busca, a categoria também é desmarcada e a lista volta a mostrar todos os produtos.",
    expected: "A categoria continua selecionada e a lista volta a mostrar todos os produtos dessa categoria.",
    context: "A busca e o filtro de categoria compartilham a mesma lista de produtos.",
    constraints: "Não altere a rota /api/products nem a paginação de 20 itens por página.",
    acceptance: "Com uma categoria selecionada, limpar a busca preserva a categoria e restaura seus resultados. Sem categoria, a busca continua funcionando.",
    delivery: "Resuma a correção e informe como foi verificada.",
  },
  funcionalidade: {
    prompt: "Por favor, adicione favoritos à lista de produtos.",
    audience: "Pessoas que navegam pelo catálogo e querem reencontrar produtos sem repetir a busca.",
    flow: "A pessoa marca um produto na lista e o vê na aba Favoritos. Ao desmarcar, ele sai da aba. A aba vazia mostra uma mensagem.",
    "feature-scope": "Inclua a marcação na lista e a aba Favoritos. Não sincronize entre dispositivos nesta entrega.",
    context: "O catálogo e os filtros de categoria já existem.",
    constraints: "Mantenha os filtros atuais e guarde os favoritos no navegador.",
    acceptance: "Favoritos persistem ao recarregar. Remover o último item exibe a mensagem de lista vazia.",
  },
  refatorar: {
    prompt: "Extraia a ordenação da lista de produtos para uma função reutilizável.",
    "refactor-scope": "Altere src/catalog/list.js e extraia a ordenação para src/catalog/sort.js.",
    behavior: "Preserve a ordem pelo menor preço, o desempate pelo nome e a paginação de 20 itens. Não mude a API pública.",
    regression: "Execute npm test. Cubra lista vazia, preços iguais e navegação para a segunda página.",
    context: "A lista e a busca hoje duplicam o comparador de produtos.",
    acceptance: "A lista e a busca retornam a mesma ordem para as entradas dos testes existentes.",
  },
};

byId("example").addEventListener("click", () => {
  const mode = selected("mode");
  const example = examples[mode];
  const exampleFields = [...fields, ...taskTemplate(mode).fields.map(({ id }) => id)];
  for (const id of exampleFields) byId(id).value = example[id] ?? "";
  byId("details").open = true;
  generate();
});

byId("clear").addEventListener("click", () => {
  for (const id of allFields) byId(id).value = "";
  output.value = "";
  lastGeneration = null;
  historyProject = null;
  updateProjectSource();
  byId("details").open = false;
  updateOutput();
  save();
  message("Rascunho limpo.");
  byId("prompt").focus();
});

byId("generate").addEventListener("click", generate);
document.addEventListener("project-profile-updated", () => {
  if (output.value && !historyProject) message("Gere o JSON novamente para aplicar o perfil selecionado.");
});
byId("use-current-project").addEventListener("click", () => {
  historyProject = null;
  updateProjectSource();
  save();
  if (output.value) message("Gere o JSON novamente para aplicar o perfil atual.");
  byId("project-profile").focus();
});

function hasDraftChanges() {
  const baseline = lastGeneration?.full;
  if (!baseline) return Boolean(output.value.trim()) || allFields.some(id => byId(id).value.trim());
  if (!validObject() || JSON.stringify(convertPrompt(readInput())) !== JSON.stringify(baseline)) return true;
  const generated = lastGeneration.cuts?.length ? shortenPrompt(baseline).revised : baseline;
  return formatJson(output.value, true) !== JSON.stringify(generated);
}

document.addEventListener("prompt-history-reopen", event => {
  if (hasDraftChanges() && !window.confirm("Reabrir o prompt vai substituir as alterações do rascunho atual. Continuar?")) {
    event.preventDefault();
    return;
  }
  const { draft, project } = event.detail;
  applyEditorDraft({ ...draft, historyProject: project }, true);
  updateTaskForm();
  updateProjectSource();
  updateGuide();
  updateOutput();
  save();
  message("Prompt reaberto. Gerar JSON salva uma nova entrada no histórico.");
  requestAnimationFrame(() => byId("prompt").focus());
});
shorten.addEventListener("change", () => {
  save();
  if (output.value) message("Gere o JSON novamente para aplicar essa opção.");
});
for (const id of allFields) {
  byId(id).addEventListener("input", save);
  byId(id).addEventListener("keydown", event => {
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      generate();
    }
  });
}
for (const radio of document.querySelectorAll(".segments input")) {
  radio.addEventListener("change", () => {
    if (radio.name === "mode") updateTaskForm();
    else updateGuide();
    save();
    if (radio.name === "mode" && output.value) message("Gere o JSON novamente para aplicar o tipo de tarefa.");
  });
}
output.addEventListener("input", () => {
  updateOutput();
  save();
  message("");
});
output.addEventListener("scroll", syncScroll);
compact.addEventListener("change", () => {
  const value = validObject();
  if (value) {
    const before = [...output.value].length;
    output.value = formatJson(output.value, compact.checked);
    const removed = before - [...output.value].length;
    message(compact.checked && removed > 0
      ? `Formatação compactada em ${number.format(removed)} caracteres.`
      : compact.checked ? "JSON no formato compacto." : "JSON no formato legível.");
  }
  updateOutput();
  save();
});

async function copyJson(successMessage) {
  try {
    await navigator.clipboard.writeText(output.value);
    message(successMessage);
  } catch {
    output.focus();
    output.select();
    message("JSON selecionado. Use Ctrl+C ou ⌘C para copiar.");
  }
}

const copyReview = byId("copy-review");
byId("copy").addEventListener("click", () => {
  const value = validObject();
  if (!value) return;
  const input = readInput();
  const baseline = lastGeneration?.full;
  const stale = Boolean(baseline) && JSON.stringify(convertPrompt(input)) !== JSON.stringify(baseline);
  const issues = reviewPrompt(value, baseline, { mode: input.mode, stale });
  if (!issues.length) {
    copyJson("Verificação concluída. JSON copiado.");
    return;
  }

  byId("copy-review-issues").replaceChildren(...issues.map(issue => {
    const item = document.createElement("li");
    item.textContent = issue;
    return item;
  }));
  copyReview.showModal();
});

byId("review-edit").addEventListener("click", event => {
  event.preventDefault();
  copyReview.close();
  output.focus();
});
byId("review-copy").addEventListener("click", () => {
  copyReview.close();
  if (validObject()) copyJson("JSON copiado após revisão dos avisos.");
});

byId("download").addEventListener("click", () => {
  downloadJsonFile(output.value, "prompt.json");
  message("Download de prompt.json iniciado.");
});

restore();
updateTaskForm();
updateProjectSource();
updateGuide();
updateOutput();
