import { $, data, dateText, db, deptName, esc, isAdmin, isCaptain, isMember, loadData, main, message, personName, startApp } from "../core.js";

const taskStatuses = [
  { value: "Bekliyor", key: "waiting" },
  { value: "Devam ediyor", key: "progress" },
  { value: "Tamamlandı", key: "done" }
];

function taskCard(task, canClaim, canUpdateStatus) {
  const ownerName = personName(task.assignee_id);
  const initials = ownerName === "Atanmamış" ? "?" : ownerName.trim().split(/\s+/).map(part => part[0]).slice(0, 2).join("").toLocaleUpperCase("tr");
  const isOwnTask = task.assignee_id === data.user.id;
  const statusControl = canUpdateStatus && isOwnTask
    ? '<select class="kanban-task-status-control" data-status="' + esc(task.id) + '" aria-label="' + esc(task.title) + ' görev durumu">' + taskStatuses.map(item => '<option value="' + item.value + '" ' + (task.status === item.value ? "selected" : "") + '>' + item.value + '</option>').join("") + '</select>'
    : canClaim && !task.assignee_id && task.status !== "Tamamlandı"
      ? '<button type="button" class="kanban-claim buton-ikincil" data-claim-task="' + esc(task.id) + '">＋ Üstlen</button>'
      : "";
  return '<article class="kanban-task"><h4>' + esc(task.title) + '</h4>' +
    '<div class="kanban-task-meta"><div class="kanban-task-assignee"><span class="kanban-avatar">' + esc(initials) + '</span><span>' + esc(ownerName) + '</span></div>' +
    '<span class="kanban-task-date-range" aria-label="Başlangıç: ' + dateText(task.starts_on) + ', son tarih: ' + dateText(task.due_on, "Süresiz") + '">' + dateText(task.starts_on) + ' → ' + dateText(task.due_on, "Süresiz") + '</span></div>' +
    (task.description ? '<details class="kanban-task-details"><summary>Açıklama</summary><p>' + esc(task.description) + '</p></details>' : '') +
    (statusControl ? '<div class="kanban-task-actions">' + statusControl + '</div>' : '') + '</article>';
}

function departmentBoard(department, index, canClaim, canUpdateStatus) {
  const tasks = data.tasks.filter(task => task.department_id === department.id);
  const tones = ["violet", "green", "amber", "blue"];
  const columns = taskStatuses.map(status => {
    const columnTasks = tasks.filter(task => task.status === status.value)
      .sort((a, b) => (a.due_on || "9999-12-31").localeCompare(b.due_on || "9999-12-31"));
    return '<section class="kanban-column column-' + status.key + '" aria-label="' + status.value + ' görevler"><div class="kanban-column-heading"><span class="kanban-status-dot"></span><h3>' + status.value + '</h3><span class="kanban-column-count">' + columnTasks.length + '</span></div><div class="kanban-column-cards">' +
      (columnTasks.length ? columnTasks.map(task => taskCard(task, canClaim, canUpdateStatus)).join("") : '<p class="kanban-empty">Bu sütunda görev yok.</p>') + '</div></section>';
  }).join("");
  return '<details class="kanban-department" data-tone="' + tones[index % tones.length] + '" open><summary class="kanban-department-summary"><span class="kanban-disclosure" aria-hidden="true"></span><span class="kanban-department-name">' + esc(department.name) + '</span><span class="kanban-department-count">' + tasks.length + ' görev</span></summary><div class="kanban-board-scroll"><div class="kanban-board">' + columns + '</div></div></details>';
}

function renderTasks() {
  const canManageOwnTasks = isMember() || isCaptain();
  const departments = isAdmin()
    ? data.departments
    : data.departments.filter(department => department.id === data.profile.department_id);
  const totalTasks = data.tasks.length;
  const board = departments.length
    ? departments.map((department, index) => departmentBoard(department, index, canManageOwnTasks, canManageOwnTasks)).join("")
    : '<section class="kanban-no-department"><h3>Departman atanmamış</h3><p>Görev panosunu görmek için bir takım yöneticisinden departman ataması iste.</p></section>';

  main.innerHTML = '<div class="kanban-page-heading"><div><span class="eyebrow">TAKIM GÖREV PANOSU</span><h2>Görevler</h2><p>' + (isAdmin() ? "Görevleri departmanlara ve durumlarına göre takip et." : "Departmanındaki görevleri takip et, üstlen veya durumunu güncelle.") + '</p></div><span class="kanban-total-count">' + totalTasks + ' görev</span></div><p id="appMessage" role="status"></p><div class="kanban-departments">' + board + '</div>';

  main.onclick = async event => {
    const claim = event.target.closest("[data-claim-task]");
    if (!claim) return;
    claim.disabled = true;
    const result = await db.from("tasks").update({ claim: true }).eq("id", claim.dataset.claimTask);
    if (result.error) {
      message("Görev üstlenilemedi: " + result.error.message, true);
      claim.disabled = false;
      return;
    }
    await loadData();
    renderTasks();
    message("Görev sana atandı.");
  };
  main.onchange = async event => {
    const select = event.target.closest("[data-status]");
    if (!select) return;
    const result = await db.from("tasks").update({ status: select.value }).eq("id", select.dataset.status);
    if (result.error) {
      message("Durum değiştirilemedi: " + result.error.message, true);
      return;
    }
    await loadData();
    renderTasks();
  };
}

export async function init() {
  if (await startApp(["departments", "people", "tasks"])) renderTasks();
}
