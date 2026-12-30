"use strict";

const sectionNames = {
  objetivo: "objetivo",
  contexto: "contexto",
  requisitos: "requisitos",
  restricoes: "restricoes",
  "criterios de aceite": "criterios_de_aceite",
  "formato da entrega": "entrega",
  entrega: "entrega",
};

const bugSectionNames = {
  "passos para reproduzir": "passos_para_reproduzir",
  "passos de reproducao": "passos_para_reproduzir",
  reproducao: "passos_para_reproduzir",
  "comportamento atual": "comportamento_atual",
  "comportamento esperado": "comportamento_esperado",
};
const bugFields = {
  reproduction: "passos_para_reproduzir",
  actual: "comportamento_atual",
  expected: "comportamento_esperado",
};
const projectFieldLabels = {
  stack: "Stack",
  convencoes: "Convenções",
  comandos_de_teste: "Comandos de teste",
};

function parseSections(prompt, names = sectionNames) {
  const sections = { objetivo: [] };
  let active = "objetivo";
  let fence = null;
  for (const line of prompt.split(/\r?\n/u)) {
    const marker = line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/u);
    if (marker && !fence) {
      fence = marker[1];
      sections[active].push(line);
      continue;
    }
    if (fence) {
      sections[active].push(line);
      if (marker && marker[1][0] === fence[0] && marker[1].length >= fence.length && !marker[2].trim()) {
        fence = null;
      }
      continue;
    }
    const header = line.match(/^(?:#{1,6} +)?([\p{L} ]+):[ \t]*(.*)$/u);
    const title = header?.[1].trim().toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
    if (title && Object.hasOwn(names, title)) {
      active = names[title];
      sections[active] ??= [];
      if (header[2]) sections[active].push(header[2]);
    } else {
      sections[active].push(line);
    }
  }
  return Object.fromEntries(Object.entries(sections).map(([key, lines]) => [key, lines.join("\n").trim()]));
}

function combine(...values) {
  return [...new Set(values.map(value => value?.trim()).filter(Boolean))].join("\n\n");
}

function convertPrompt(input) {
  const isBug = input.mode === "corrigir";
  const sections = parseSections(input.prompt.trim(), isBug ? { ...sectionNames, ...bugSectionNames } : sectionNames);
  if (!sections.objetivo) return null;
  const tasks = { criar: "criar_app", editar: "editar_app", corrigir: "corrigir_bug" };
  const result = { tarefa: tasks[input.mode] ?? tasks.editar, objetivo: sections.objetivo };
  if (isBug) {
    for (const [id, key] of Object.entries(bugFields)) {
      const value = combine(sections[key], input[id]);
      if (value) result[key] = value;
    }
  }
  const optional = {
    contexto: combine(sections.contexto, input.context),
    requisitos: combine(sections.requisitos, input.requirements),
    restricoes: combine(sections.restricoes, input.constraints),
    criterios_de_aceite: combine(sections.criterios_de_aceite, input.acceptance),
    entrega: combine(sections.entrega, input.delivery),
  };
  for (const [key, value] of Object.entries(optional)) {
    if (value) result[key] = value;
  }
  if (input.project && Object.keys(input.project).length) result.projeto = input.project;
  return result;
}

const shorterPhrases = [
  [/^por (?:favor|gentileza),[ \t]+/iu, ""],
  [/^eu[ \t]+(?=(?:gostaria|preciso|quero)\b)/iu, ""],
  [/^gostaria de[ \t]+(?=(?:adicionar|alterar|ajustar|atualizar|criar|corrigir|editar|implementar|incluir|melhorar|remover)\b)/iu, ""],
  [/^o que eu preciso é que[ \t]+/iu, "Preciso que "],
  [/\b(?:com o objetivo de|a fim de)[ \t]+(?=\p{L})/giu, "para "],
  [/\bpor meio da utilização de[ \t]+(?=\p{L})/giu, "com "],
];

function shortenText(text, field, cuts) {
  let fence = null;
  let literalContext = false;
  return text.split("\n").map(line => {
    const marker = line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/u);
    if (fence) {
      if (marker && marker[1][0] === fence[0] && marker[1].length >= fence.length && !marker[2].trim()) {
        fence = null;
      }
      return line;
    }
    if (marker) {
      fence = marker[1];
      return line;
    }
    // XML, HTML and quoted blocks can contain text that must be reproduced verbatim.
    if (/^\s*</u.test(line)) {
      if (/^\s*<\//u.test(line)) literalContext = false;
      else if (!/<\/|\/>/u.test(line)) literalContext = true;
      return line;
    }
    if (literalContext || /^(?: {4}|\t|\s*>)/u.test(line) || /[`"'“”‘’<>?]/u.test(line)) return line;

    const [, prefix, content] = line.match(/^(\s*(?:(?:[-*+] |\d+[.)] ))?)([\s\S]*)$/u);
    let shorter = content;
    for (const [pattern, replacement] of shorterPhrases) {
      shorter = shorter.replace(pattern, replacement);
    }
    if (!shorter || shorter.length >= content.length) return line;

    const after = prefix + shorter;
    cuts.push({ field, before: line, after });
    return after;
  }).join("\n");
}

const fieldLabels = {
  objetivo: "Objetivo",
  passos_para_reproduzir: "Passos para reproduzir",
  comportamento_atual: "Comportamento atual",
  comportamento_esperado: "Comportamento esperado",
  contexto: "Contexto",
  requisitos: "Requisitos",
  restricoes: "Restrições",
  criterios_de_aceite: "Critérios de aceite",
  entrega: "Entrega",
};

function shortenPrompt(prompt) {
  const cuts = [];
  const revised = { ...prompt };
  for (const [key, label] of Object.entries(fieldLabels)) {
    if (prompt[key]) revised[key] = shortenText(prompt[key], label, cuts);
  }
  return { revised, cuts };
}

function originalText(input) {
  const extras = [
    ...(input.mode === "corrigir" ? Object.entries(bugFields) : []),
    ["context", "contexto"], ["requirements", "requisitos"], ["constraints", "restricoes"],
    ["acceptance", "criterios_de_aceite"], ["delivery", "entrega"],
  ];
  const sections = [input.prompt.trim()];
  for (const [id, field] of extras) {
    const value = input[id]?.trim();
    if (value) sections.push(`${fieldLabels[field]}: ${value}`);
  }
  for (const [key, label] of Object.entries(projectFieldLabels)) {
    if (input.project?.[key]) sections.push(`${label}: ${input.project[key]}`);
  }
  return sections.join("\n\n");
}

function formatJson(text, compact) {
  // Change only JSON whitespace, preserving string escapes, key order and number spelling.
  const tokens = text.match(/"(?:\\[\s\S]|[^"\\])*"|[{}\[\],:]|[^\s{}\[\],:"]+/gu);
  if (compact) return tokens.join("");

  let depth = 0;
  let previous = "";
  let result = "";
  const line = () => "\n" + "  ".repeat(depth);
  for (const token of tokens) {
    const opens = previous === "{" || previous === "[";
    if (token === "}" || token === "]") {
      depth -= 1;
      if (!opens) result += line();
    } else if (opens || previous === ",") {
      result += line();
    } else if (previous === ":") {
      result += " ";
    }
    result += token;
    if (token === "{" || token === "[") depth += 1;
    previous = token;
  }
  return result;
}
