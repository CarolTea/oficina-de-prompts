"use strict";

const projectStorageKey = "oficina-projects-v1";
const projectPicker = document.getElementById("project-profile");
const projectIncludes = document.getElementById("project-includes");
const projectChecks = [...projectIncludes.querySelectorAll("input")];
const projectDialog = document.getElementById("project-dialog");
const projectForm = document.getElementById("project-form");
const projectName = document.getElementById("project-name");
const projectError = document.getElementById("project-form-error");
const projectStatus = document.getElementById("project-status");
const editProjectButton = document.getElementById("edit-project");
const deleteProjectButton = document.getElementById("delete-project");
const projectImportFile = document.getElementById("project-import-file");
const exportProjectButton = document.getElementById("export-projects");
const projectExportDialog = document.getElementById("project-export-dialog");
const projectExportForm = document.getElementById("project-export-form");
const projectInputs = {
  stack: document.getElementById("project-stack"),
  convencoes: document.getElementById("project-conventions"),
  comandos_de_teste: document.getElementById("project-tests"),
};
let editingProjectId = "";
let exportingProjectId = "";
let projectStorageAvailable = true;
let projectState = { selectedId: "", profiles: [] };

function readProjectState() {
  if (!projectStorageAvailable) return projectState;
  try {
    const saved = JSON.parse(localStorage.getItem(projectStorageKey));
    const profiles = Array.isArray(saved?.profiles) ? saved.profiles.filter(profile =>
      typeof profile?.id === "string" && typeof profile.name === "string"
      && Array.isArray(profile.included) && profile.values && typeof profile.values === "object") : [];
    return { selectedId: saved?.selectedId ?? "", profiles };
  } catch {
    return projectState;
  }
}

function projectHasField(profile, key) {
  const value = profile?.values[key];
  return typeof value === "string" && Boolean(value.trim());
}

function selectedProjectFields() {
  const profile = projectState.profiles.find(item => item.id === projectState.selectedId);
  return Object.fromEntries(projectKeys
    .filter(key => projectHasField(profile, key) && profile.included.includes(key))
    .map(key => [key, profile.values[key]]));
}

function selectedProjectSnapshot() {
  const profile = projectState.profiles.find(item => item.id === projectState.selectedId);
  return { id: profile?.id ?? "", name: profile?.name ?? "Sem perfil", fields: selectedProjectFields() };
}

function renderProjectProfiles() {
  const active = projectState.profiles.find(profile => profile.id === projectState.selectedId);
  projectPicker.replaceChildren(
    new Option("Sem perfil", ""),
    ...projectState.profiles.map(profile => new Option(profile.name, profile.id)),
  );
  projectPicker.value = active?.id ?? "";
  projectIncludes.hidden = !active;
  editProjectButton.hidden = !active;
  exportProjectButton.disabled = !projectState.profiles.length;
  for (const check of projectChecks) {
    check.disabled = !projectHasField(active, check.value);
    check.checked = !check.disabled && active.included.includes(check.value);
  }
}

function persistProjectState(next, message = "") {
  const before = JSON.stringify(selectedProjectFields());
  projectState = next;
  try {
    localStorage.setItem(projectStorageKey, JSON.stringify(projectState));
    projectStorageAvailable = true;
  } catch {
    projectStorageAvailable = false;
    message = "O navegador impediu o salvamento. Esta alteração fica disponível só nesta aba.";
  }
  renderProjectProfiles();
  projectStatus.textContent = message;
  if (JSON.stringify(selectedProjectFields()) !== before) {
    document.dispatchEvent(new Event("project-profile-updated"));
  }
}

function openProjectDialog(profile) {
  editingProjectId = profile?.id ?? "";
  projectForm.reset();
  projectError.textContent = "";
  document.getElementById("project-dialog-title").textContent = profile ? "Editar perfil de projeto" : "Novo perfil de projeto";
  deleteProjectButton.hidden = !profile;
  projectName.value = profile?.name ?? "";
  for (const key of projectKeys) projectInputs[key].value = profile?.values[key] ?? "";
  projectDialog.showModal();
}

document.getElementById("new-project").addEventListener("click", () => openProjectDialog());
editProjectButton.addEventListener("click", () => {
  const active = projectState.profiles.find(profile => profile.id === projectState.selectedId);
  if (active) openProjectDialog(active);
});
document.getElementById("cancel-project").addEventListener("click", () => projectDialog.close());

document.getElementById("import-projects").addEventListener("click", () => projectImportFile.click());
projectImportFile.addEventListener("change", async () => {
  const file = projectImportFile.files[0];
  projectImportFile.value = "";
  if (!file) return;

  const text = await file.text().catch(() => null);
  if (text === null) {
    projectStatus.textContent = "Não foi possível ler o arquivo selecionado.";
    return;
  }
  let incoming;
  try {
    incoming = parseProjectProfiles(text);
  } catch (error) {
    projectStatus.textContent = error.message;
    return;
  }

  const state = readProjectState();
  const { profiles, imported, renamed, skipped, firstImportedId } = mergeProjectProfiles(state.profiles, incoming);
  if (!imported) {
    projectStatus.textContent = "Os perfis deste arquivo já estão neste navegador.";
    return;
  }
  const current = state.profiles.find(profile => profile.id === state.selectedId);
  const status = [imported === 1 ? "1 perfil importado." : `${imported} perfis importados.`];
  if (renamed) status.push(renamed === 1 ? "1 perfil recebeu outro nome." : `${renamed} perfis receberam outros nomes.`);
  if (skipped) status.push(skipped === 1 ? "1 perfil idêntico já existia." : `${skipped} perfis idênticos já existiam.`);
  persistProjectState({ selectedId: current?.id ?? firstImportedId, profiles }, status.join(" "));
});

exportProjectButton.addEventListener("click", () => {
  const active = projectState.profiles.find(profile => profile.id === projectState.selectedId);
  exportingProjectId = active?.id ?? "";
  document.getElementById("export-selected-option").hidden = !active;
  document.getElementById("export-selected-name").textContent = active?.name ?? "";
  projectExportForm.elements["export-scope"].value = active ? "selected" : "all";
  projectExportDialog.showModal();
});
document.getElementById("cancel-project-export").addEventListener("click", () => projectExportDialog.close());
projectExportForm.addEventListener("submit", event => {
  event.preventDefault();
  const state = readProjectState();
  const profiles = projectExportForm.elements["export-scope"].value === "all"
    ? state.profiles : state.profiles.filter(profile => profile.id === exportingProjectId);
  projectExportDialog.close();
  if (!profiles.length) {
    projectStatus.textContent = "O perfil escolhido não está mais disponível para exportar.";
    return;
  }
  downloadJsonFile(serializeProjectProfiles(profiles), "oficina-perfis.json");
  projectStatus.textContent = profiles.length === 1 ? "Exportação de 1 perfil iniciada." : `Exportação de ${profiles.length} perfis iniciada.`;
});

projectPicker.addEventListener("change", () => {
  persistProjectState({ ...readProjectState(), selectedId: projectPicker.value });
});

projectIncludes.addEventListener("change", event => {
  const check = event.target;
  if (!projectChecks.includes(check)) return;
  const state = readProjectState();
  const profiles = state.profiles.map(profile => {
    if (profile.id !== projectPicker.value || !projectHasField(profile, check.value)) return profile;
    const included = new Set(profile.included);
    if (check.checked) included.add(check.value);
    else included.delete(check.value);
    return { ...profile, included: [...included] };
  });
  persistProjectState({ selectedId: projectPicker.value, profiles });
  check.focus();
});

projectForm.addEventListener("submit", event => {
  event.preventDefault();
  const name = projectName.value.trim();
  const values = Object.fromEntries(projectKeys.map(key => [key, projectInputs[key].value]));
  const available = projectKeys.filter(key => values[key].trim());
  const state = readProjectState();
  const previous = state.profiles.find(profile => profile.id === editingProjectId);
  if (!name) {
    projectError.textContent = "Informe um nome para o perfil.";
    projectName.focus();
    return;
  }
  if (state.profiles.some(profile => profile.id !== editingProjectId
      && projectNames.compare(profile.name, name) === 0)) {
    projectError.textContent = "Já existe um perfil com esse nome.";
    projectName.focus();
    return;
  }
  if (!available.length) {
    projectError.textContent = "Preencha pelo menos um campo do projeto.";
    projectInputs.stack.focus();
    return;
  }
  if (editingProjectId && !previous) {
    projectError.textContent = "Este perfil foi excluído em outra aba. Abra um novo perfil para salvar.";
    return;
  }

  const id = previous?.id ?? newProjectId();
  const included = available.filter(key => !projectHasField(previous, key) || previous.included.includes(key));
  const profile = { id, name, values, included };
  const profiles = previous
    ? state.profiles.map(item => item.id === id ? profile : item)
    : [...state.profiles, profile];

  persistProjectState({ selectedId: id, profiles }, "Perfil salvo neste navegador.");
  projectDialog.close();
  projectPicker.focus();
});

deleteProjectButton.addEventListener("click", () => {
  const state = readProjectState();
  const profile = state.profiles.find(item => item.id === editingProjectId);
  if (profile && !window.confirm(`Excluir o perfil “${profile.name}” deste navegador?`)) return;
  persistProjectState({
    selectedId: state.selectedId === editingProjectId ? "" : state.selectedId,
    profiles: state.profiles.filter(item => item.id !== editingProjectId),
  }, "Perfil excluído.");
  projectDialog.close();
  projectPicker.focus();
});

window.addEventListener("storage", event => {
  if (event.key !== projectStorageKey && event.key !== null) return;
  if (!projectStorageAvailable) return;
  const before = JSON.stringify(selectedProjectFields());
  projectState = readProjectState();
  renderProjectProfiles();
  if (JSON.stringify(selectedProjectFields()) !== before) {
    document.dispatchEvent(new Event("project-profile-updated"));
  }
});

projectState = readProjectState();
renderProjectProfiles();
