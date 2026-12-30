"use strict";

const historyDialog = document.getElementById("history-dialog");
const historyProfileFilter = document.getElementById("history-profile-filter");
const historyTaskFilter = document.getElementById("history-task-filter");
const historyStatus = document.getElementById("history-status");
const historyList = document.getElementById("history-list");
const historyDate = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" });
const historyTasks = Object.fromEntries(Object.values(taskTemplates).map(({ task, name }) => [task, name]));
let historyConnection;
let historyEntries = [];
let historyRead = 0;

function historyDatabase() {
  if (!historyConnection) {
    historyConnection = new Promise((resolve, reject) => {
      const request = indexedDB.open("oficina-prompt-history", 1);
      request.onupgradeneeded = () => request.result.createObjectStore("prompts", { keyPath: "id" });
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const database = request.result;
        database.onversionchange = () => {
          database.close();
          historyConnection = null;
        };
        resolve(database);
      };
    }).catch(error => {
      historyConnection = null;
      throw error;
    });
  }
  return historyConnection;
}

async function historyTransaction(mode, action) {
  const database = await historyDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction("prompts", mode);
    const request = action(transaction.objectStore("prompts"));
    transaction.oncomplete = () => resolve(request.result);
    transaction.onabort = () => reject(transaction.error ?? request.error);
  });
}

async function savePromptHistory(draft, project) {
  const entry = {
    id: crypto.randomUUID(),
    createdAt: Date.now(),
    title: draft.lastGeneration.full.objetivo,
    task: draft.lastGeneration.full.tarefa,
    project,
    draft,
  };
  await historyTransaction("readwrite", store => store.add(entry));
  if (historyDialog.open) await refreshPromptHistory();
}

function renderHistoryFilters() {
  const previous = historyProfileFilter.value;
  const profiles = new Map();
  for (const { project } of historyEntries) {
    if (!profiles.has(project.id)) profiles.set(project.id, project.name);
  }
  historyProfileFilter.replaceChildren(
    new Option("Todos os perfis", "all"),
    ...[...profiles].map(([id, name]) => new Option(name, id)),
  );
  historyProfileFilter.value = profiles.has(previous) ? previous : "all";
}

function historyItem(entry) {
  const item = document.createElement("li");
  const text = document.createElement("div");
  const title = document.createElement("strong");
  title.id = `history-entry-${entry.id}`;
  title.textContent = entry.title;
  const meta = document.createElement("p");
  const date = document.createElement("time");
  date.dateTime = new Date(entry.createdAt).toISOString();
  date.textContent = historyDate.format(entry.createdAt);
  meta.append(historyTasks[entry.task] ?? entry.task, " · ", entry.project.name, " · ", date);
  text.append(title, meta);

  const actions = document.createElement("div");
  actions.className = "history-item-actions";
  const open = document.createElement("button");
  open.type = "button";
  open.className = "secondary";
  open.textContent = "Reabrir";
  open.setAttribute("aria-describedby", title.id);
  open.addEventListener("click", () => {
    const accepted = document.dispatchEvent(new CustomEvent("prompt-history-reopen", { detail: entry, cancelable: true }));
    if (accepted) historyDialog.close();
  });

  const remove = document.createElement("button");
  remove.type = "button";
  remove.className = "plain muted";
  remove.textContent = "Excluir";
  remove.setAttribute("aria-describedby", title.id);
  remove.addEventListener("click", async () => {
    if (!window.confirm("Excluir este prompt do histórico deste navegador?")) return;
    remove.disabled = true;
    try {
      await historyTransaction("readwrite", store => store.delete(entry.id));
      await refreshPromptHistory();
      historyTaskFilter.focus();
    } catch {
      historyStatus.textContent = "Não foi possível excluir este prompt do histórico.";
      remove.disabled = false;
    }
  });
  actions.append(open, remove);
  item.append(text, actions);
  return item;
}

function renderPromptHistory() {
  if (!historyEntries.length) {
    historyStatus.textContent = "Nenhum prompt salvo neste navegador.";
    historyList.replaceChildren();
    return;
  }
  const profile = historyProfileFilter.value;
  const task = historyTaskFilter.value;
  const filtered = historyEntries.filter(entry =>
    (profile === "all" || entry.project.id === profile) && (!task || entry.task === task));
  historyStatus.textContent = filtered.length
    ? `${filtered.length} ${filtered.length === 1 ? "prompt" : "prompts"}`
    : "Nenhum prompt corresponde aos filtros.";
  historyList.replaceChildren(...filtered.map(historyItem));
}

async function refreshPromptHistory() {
  const read = ++historyRead;
  try {
    const entries = await historyTransaction("readonly", store => store.getAll());
    if (read !== historyRead) return;
    historyEntries = entries.sort((a, b) => b.createdAt - a.createdAt);
    renderHistoryFilters();
    renderPromptHistory();
  } catch {
    if (read !== historyRead) return;
    historyStatus.textContent = "Não foi possível acessar o histórico neste navegador.";
    historyList.replaceChildren();
  }
}

for (const [task, name] of Object.entries(historyTasks)) historyTaskFilter.add(new Option(name, task));
historyProfileFilter.addEventListener("change", renderPromptHistory);
historyTaskFilter.addEventListener("change", renderPromptHistory);
document.getElementById("open-history").addEventListener("click", () => {
  historyStatus.textContent = "Carregando histórico…";
  historyList.replaceChildren();
  historyDialog.showModal();
  refreshPromptHistory();
});
