"use strict";

const projectKeys = Object.keys(projectFieldLabels);
const projectFileFormat = "oficina-de-prompts/project-profiles";
const projectFileVersion = 1;
const maxProjectNameLength = 80;
const projectNames = new Intl.Collator("pt-BR", { sensitivity: "accent" });

function newProjectId() {
  return crypto.getRandomValues(new Uint32Array(4)).join("-");
}

function portableProject({ name, values, included }) {
  const fields = Object.fromEntries(projectKeys.map(key => [key, typeof values[key] === "string" ? values[key] : ""]));
  return { name, values: fields, included: projectKeys.filter(key => fields[key].trim() && included.includes(key)) };
}

function serializeProjectProfiles(profiles) {
  return JSON.stringify({
    format: projectFileFormat,
    version: projectFileVersion,
    profiles: profiles.map(portableProject),
  }, null, 2);
}

function parseProjectProfiles(text) {
  let file;
  try {
    file = JSON.parse(text.trim());
  } catch {
    throw new Error("O arquivo não contém JSON válido.");
  }
  if (file?.format !== projectFileFormat) {
    throw new Error("Selecione um arquivo de perfis exportado pela Oficina de Prompts.");
  }
  if (file.version !== projectFileVersion) {
    throw new Error("Esta versão do arquivo de perfis ainda não é compatível.");
  }
  if (!Array.isArray(file.profiles) || !file.profiles.length) {
    throw new Error("O arquivo não contém perfis para importar.");
  }

  return file.profiles.map((profile, index) => {
    const name = typeof profile?.name === "string" ? profile.name.trim() : "";
    const values = profile?.values;
    const included = profile?.included;
    const validFields = values && typeof values === "object" && !Array.isArray(values)
      && Object.entries(values).every(([key, value]) => projectKeys.includes(key) && typeof value === "string")
      && Object.values(values).some(value => value.trim());
    if (!name || name.length > maxProjectNameLength || !validFields
        || !Array.isArray(included) || !included.every(key => projectKeys.includes(key) && values[key]?.trim())) {
      throw new Error(`O perfil ${index + 1} tem nome, campos ou seleção inválidos. Nenhum perfil foi importado.`);
    }
    return portableProject({ name, values, included });
  });
}

function mergeProjectProfiles(existing, incoming) {
  const profiles = [...existing];
  let firstImportedId = "";
  let imported = 0;
  let skipped = 0;
  let renamed = 0;

  for (const profile of incoming) {
    let name = profile.name;
    let collision = profiles.find(item => projectNames.compare(item.name, name) === 0);
    let suffixNumber = 2;
    while (collision) {
      const current = portableProject(collision);
      if (JSON.stringify(current.values) === JSON.stringify(profile.values)
          && JSON.stringify(current.included) === JSON.stringify(profile.included)) break;
      const suffix = ` (${suffixNumber++})`;
      const base = profile.name.slice(0, maxProjectNameLength - suffix.length).replace(/[\uD800-\uDBFF]$/u, "").trimEnd();
      name = base + suffix;
      collision = profiles.find(item => projectNames.compare(item.name, name) === 0);
    }
    if (collision) {
      skipped += 1;
      continue;
    }

    const id = newProjectId();
    profiles.push({ ...profile, id, name });
    firstImportedId ||= id;
    imported += 1;
    if (name !== profile.name) renamed += 1;
  }

  return { profiles, firstImportedId, imported, skipped, renamed };
}

function downloadJsonFile(text, filename) {
  const url = URL.createObjectURL(new Blob([text], { type: "application/json;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
