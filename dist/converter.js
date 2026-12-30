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

const taskTemplates = {
  criar: { task: "criar_app", name: "Criar app", fields: [] },
  editar: { task: "editar_app", name: "Editar app", fields: [] },
  corrigir: {
    task: "corrigir_bug",
    name: "Corrigir bug",
    label: "Qual bug a IA deve corrigir?",
    placeholder: "Ex.: Corrija o erro que acontece ao limpar a busca por produtos.",
    fields: [
      {
        id: "reproduction", key: "passos_para_reproduzir", label: "Passos para reproduzir",
        aliases: ["Passos de reprodução", "Reprodução"],
        warning: "Inclua os passos para reproduzir o bug.",
      },
      { id: "actual", key: "comportamento_atual", label: "Comportamento atual", warning: "Descreva o comportamento atual." },
      { id: "expected", key: "comportamento_esperado", label: "Comportamento esperado", warning: "Descreva o comportamento esperado." },
    ],
  },
  funcionalidade: {
    task: "criar_funcionalidade",
    name: "Criar funcionalidade",
    label: "Qual funcionalidade a IA deve criar?",
    placeholder: "Ex.: Permita favoritar produtos para encontrá-los depois.",
    fields: [
      {
        id: "audience", key: "publico_e_necessidade", label: "Público e necessidade",
        warning: "Indique quem vai usar a funcionalidade e qual necessidade ela resolve.",
      },
      { id: "flow", key: "fluxo_esperado", label: "Fluxo esperado", warning: "Descreva o fluxo esperado da funcionalidade." },
      {
        id: "feature-scope", key: "escopo_da_funcionalidade", label: "Escopo da funcionalidade",
        warning: "Defina o escopo da funcionalidade e o que fica fora dele.",
        reviewChange: "O escopo da funcionalidade mudou. Confira o que deve entrar ou ficar de fora.",
      },
    ],
  },
  refatorar: {
    task: "refatorar",
    name: "Refatorar",
    label: "O que a IA deve refatorar?",
    placeholder: "Ex.: Extraia a lógica de ordenação da lista para uma função reutilizável.",
    fields: [
      {
        id: "refactor-scope", key: "escopo_da_refatoracao", label: "Escopo da refatoração",
        warning: "Indique os módulos ou arquivos que podem ser refatorados.",
      },
      {
        id: "behavior", key: "comportamento_a_preservar", label: "Comportamento a preservar",
        warning: "Descreva o comportamento que a refatoração precisa preservar.",
        reviewChange: "O comportamento a preservar mudou. Confira as garantias que devem continuar valendo.",
      },
      {
        id: "regression", key: "verificacao_de_regressao", label: "Verificação de regressão",
        warning: "Informe quais testes ou cenários usar para verificar regressões.",
      },
    ],
  },
};
const taskFields = Object.values(taskTemplates).flatMap(template => template.fields);
const taskTemplate = mode => Object.hasOwn(taskTemplates, mode) ? taskTemplates[mode] : taskTemplates.editar;
const projectFieldLabels = {
  stack: "Stack",
  convencoes: "Convenções",
  comandos_de_teste: "Comandos de teste",
};

function sectionTitle(title) {
  return title.trim().toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
}

function parseSections(prompt, fields) {
  const names = { ...sectionNames };
  for (const { key, label, aliases = [] } of fields) {
    for (const title of [label, ...aliases]) names[sectionTitle(title)] = key;
  }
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
    const title = header && sectionTitle(header[1]);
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
  const template = taskTemplate(input.mode);
  const sections = parseSections(input.prompt.trim(), template.fields);
  if (!sections.objetivo) return null;
  const result = { tarefa: template.task, objetivo: sections.objetivo };
  for (const { id, key } of template.fields) {
    const value = combine(sections[key], input[id]);
    if (value) result[key] = value;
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
  ...Object.fromEntries(taskFields.map(({ key, label }) => [key, label])),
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
    // Regression instructions can contain shell commands without quotes or fences.
    if (prompt[key] && key !== "verificacao_de_regressao") revised[key] = shortenText(prompt[key], label, cuts);
  }
  return { revised, cuts };
}

function originalText(input) {
  const extras = [
    ...taskTemplate(input.mode).fields.map(({ id, key }) => [id, key]),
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
