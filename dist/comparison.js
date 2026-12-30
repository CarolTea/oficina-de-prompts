"use strict";

const tokenState = byId("comparison-state");
const tokenTable = byId("comparison-data");
const cutsPanel = byId("cuts");
const percentage = new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 1 });
let request = 0;
let pendingCount;
let displayedCuts;
let tokenWorker;

function savingsLabel(baseline, actual, approximate) {
  if (baseline <= 0) return "";
  const savings = (baseline - actual) / baseline;
  const magnitude = Math.abs(savings);
  const amount = magnitude > 0 && magnitude < 0.001 ? "< 0,1%" : percentage.format(magnitude);
  const direction = savings < 0 ? " a mais" : " de economia";
  return `${approximate ? "≈ " : ""}${amount}${direction} vs. JSON sem cortes`;
}

function fillRow(label, counts, approximate) {
  const row = document.createElement("tr");
  const labelCell = document.createElement("th");
  labelCell.scope = "row";
  labelCell.textContent = label;
  row.append(labelCell);
  const cells = counts.map(count => {
    const cell = document.createElement("td");
    cell.textContent = `${approximate ? "≈ " : ""}${number.format(count)}`;
    row.append(cell);
    return cell;
  });
  const difference = counts[2] - counts[0];
  const change = document.createElement("small");
  const sign = difference < 0 ? "−" : "+";
  change.textContent = difference === 0
    ? "Igual ao pedido"
    : `${approximate ? "≈ " : ""}${sign}${number.format(Math.abs(difference))} vs. pedido`;
  const savings = document.createElement("small");
  savings.className = "token-savings";
  savings.textContent = savingsLabel(counts[1], counts[2], approximate);
  cells[2].append(savings, change);
  return row;
}

function workerUnavailable() {
  tokenTable.hidden = true;
  tokenState.textContent = "Não foi possível carregar a contagem de tokens. Tente recarregar a página.";
  tokenWorker?.terminate();
  tokenWorker = null;
}

function getTokenWorker() {
  if (tokenWorker) return tokenWorker;
  tokenWorker = new Worker("token-worker.js", { type: "module" });
  tokenWorker.addEventListener("message", ({ data }) => {
    if (data.request !== request) return;
    if (data.error) {
      workerUnavailable();
      return;
    }
    byId("token-rows").replaceChildren(
      fillRow("OpenAI", data.openai, false),
      fillRow("Claude", data.claude, true),
    );
    tokenTable.hidden = false;
    tokenState.textContent = "";
  });
  tokenWorker.addEventListener("error", workerUnavailable);
  return tokenWorker;
}

function updateCuts(cuts) {
  if (displayedCuts === cuts) return;
  displayedCuts = cuts;
  cutsPanel.open = false;
  cutsPanel.hidden = !cuts?.length;
  if (!cuts?.length) return;
  byId("cuts-summary").textContent = cuts.length === 1 ? "Revisar 1 corte" : `Revisar ${cuts.length} cortes`;
  const entries = cuts.map(({ field, before, after }) => {
    const item = document.createElement("div");
    item.className = "cut";
    const title = document.createElement("strong");
    title.textContent = field;
    const removed = document.createElement("del");
    removed.textContent = before;
    const added = document.createElement("ins");
    added.textContent = after;
    const original = document.createElement("p");
    original.append("Antes: ", removed);
    const revised = document.createElement("p");
    revised.append("Depois: ", added);
    item.append(title, original, revised);
    return item;
  });
  byId("cuts-list").replaceChildren(...entries);
}

function updateComparison() {
  clearTimeout(pendingCount);
  request += 1;
  updateCuts(lastGeneration?.cuts);
  const hasCurrent = Boolean(validObject());
  if (!hasCurrent || !lastGeneration?.original || !lastGeneration?.full) {
    tokenTable.hidden = true;
    tokenState.textContent = output.value.trim() && !hasCurrent
      ? "Corrija o JSON para comparar os tokens."
      : "Gere um JSON para comparar os tamanhos.";
    return;
  }

  const currentRequest = request;
  const texts = [
    lastGeneration.original,
    JSON.stringify(lastGeneration.full, null, compact.checked ? 0 : 2),
    output.value,
  ];
  if (tokenTable.hidden) tokenState.textContent = "Calculando tokens…";
  pendingCount = setTimeout(() => {
    try {
      getTokenWorker().postMessage({ request: currentRequest, texts });
    } catch {
      workerUnavailable();
    }
  }, 150);
}

document.addEventListener("prompt-output-updated", updateComparison);
updateComparison();
