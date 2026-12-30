"use strict";

const protectedText = [
  {
    label: "Caminhos ou endereços alterados",
    pattern: /https?:\/\/[^\s<>"'“”‘’`]+|(?<![\p{L}\p{N}_])(?:[A-Za-z]:\\|[./\\]*)(?:[\p{L}\p{N}_@.-]+[/\\])+[\p{L}\p{N}_@.-]+|(?<![\p{L}\p{N}_])\/[\p{L}\p{N}_@.-]+|\b[\w-]+(?:\.[\w-]+)*\.(?:[cm]?[jt]sx?|json|html?|css|scss|py|rb|go|rs|java|php|sql|md|ya?ml|toml|txt|xml|csv|env|lock|sh|png|svg)\b/giu,
    normalize: value => value.replace(/[),.;!?]+$/u, ""),
  },
  {
    label: "Números ou limites alterados",
    pattern: /(?<![\p{L}\p{N}_])(?:(?:pelo menos|no m[ií]nimo|no m[aá]ximo|at[eé]|acima de|abaixo de|mais de|menos de)\s+|[<>≤≥]=?\s*)?[-+−]?\d+(?:[.,]\d+)*(?:\s*%)?(?![\p{L}\p{N}_])/giu,
    normalize: value => value.toLowerCase().replace(/\s+/gu, " ").replace(/\s+%/u, "%"),
  },
  {
    label: "Negações ou exceções removidas",
    pattern: /(?<!\p{L})(?:não|nunca|jamais|nem|sem|exceto|proibid[oa]s?)(?!\p{L})/giu,
    normalize: value => value.toLowerCase(),
  },
];

function missingMatches(original, current, { pattern, normalize }) {
  const remaining = new Map();
  for (const match of current.matchAll(pattern)) {
    const value = normalize(match[0]);
    remaining.set(value, (remaining.get(value) ?? 0) + 1);
  }
  const missing = new Set();
  for (const match of original.matchAll(pattern)) {
    const value = normalize(match[0]);
    const count = remaining.get(value) ?? 0;
    if (count) remaining.set(value, count - 1);
    else missing.add(value);
  }
  return [...missing];
}

function reviewPrompt(value, baseline, options = {}) {
  const issues = [];
  const required = {
    objetivo: "Descreva o objetivo da tarefa.",
    criterios_de_aceite: "Inclua critérios de aceite para conferir se a tarefa ficou pronta.",
  };
  const tasks = new Set([value.tarefa, baseline?.tarefa]);
  if (!baseline) tasks.add(taskTemplate(options.mode).task);
  for (const template of Object.values(taskTemplates)) {
    if (!tasks.has(template.task)) continue;
    for (const { key, warning } of template.fields) required[key] = warning;
  }

  if (options.stale) issues.push("O pedido mudou depois da última geração. Gere o JSON novamente se quiser incluir as mudanças.");
  if (baseline?.tarefa && value.tarefa !== baseline.tarefa) issues.push("O tipo de tarefa do JSON mudou desde a geração.");

  const hasText = key => typeof value[key] === "string" && Boolean(value[key].trim());
  for (const [key, tip] of Object.entries(required)) {
    if (!hasText(key)) issues.push(tip);
  }

  for (const [key, field] of Object.entries(fieldLabels)) {
    const original = baseline?.[key];
    if (typeof original !== "string" || !original.trim()) continue;
    if (!hasText(key)) {
      if (!Object.hasOwn(required, key)) issues.push(`O campo “${field}” do pedido original está vazio ou ausente no JSON atual.`);
      continue;
    }
    if (original === value[key]) continue;

    for (const check of protectedText) {
      const missing = missingMatches(original, value[key], check);
      if (!missing.length) continue;
      const examples = missing.slice(0, 4).map(item => `“${item}”`).join(", ");
      const more = missing.length > 4 ? ` e mais ${missing.length - 4}` : "";
      issues.push(`${check.label} em “${field}”: ${examples}${more}.`);
    }
  }
  for (const { key, label, reviewChange } of taskFields) {
    const original = baseline?.[key];
    if (!reviewChange || typeof original !== "string" || !hasText(key)) continue;
    const current = value[key].trim();
    if (current !== original.trim() && current !== shortenText(original, label, []).trim()) issues.push(reviewChange);
  }
  for (const [key, field] of Object.entries(projectFieldLabels)) {
    const original = baseline?.projeto?.[key];
    if (typeof original === "string" && original !== value.projeto?.[key]) {
      issues.push(`“${field}” do perfil de projeto mudou ou está ausente no JSON atual.`);
    }
  }
  return issues;
}
