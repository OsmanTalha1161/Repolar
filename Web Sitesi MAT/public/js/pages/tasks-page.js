import { $, data, dateText, db, deptName, esc, isAdmin, isCaptain, isMember, loadData, main, message, personName, startApp } from "../core.js";

function taskTable(tasks, options = {}) {
  const rows = tasks.map(task => {
    let status = '<span class="task-status-pill ' + (task.status === "Tamamlandı" ? "status-done" : task.status === "Devam ediyor" ? "status-active" : "status-waiting") + '">' + esc(task.status) + '</span>';
    if (options.changeStatus && task.assignee_id === data.user.id) {
      status = '<select data-status="' + esc(task.id) + '" aria-label="' + esc(task.title) + ' görev durumu"><option ' + (task.status === "Bekliyor" ? "selected" : "") + '>Bekliyor</option><option ' + (task.status === "Devam ediyor" ? "selected" : "") + '>Devam ediyor</option><option ' + (task.status === "Tamamlandı" ? "selected" : "") + ">Tamamlandı</option></select>";
    } else if (options.claim && !task.assignee_id) {
      status = '<button type="button" class="buton-ikincil claim-task" data-claim-task="' + esc(task.id) + '">Görevi üstlen</button>';
    }
    return "<tr><td class=\"task-name\"><strong>" + esc(task.title) + "</strong>" + (task.description ? "<span class=\"task-description\">" + esc(task.description) + "</span>" : "") + "</td>" +
      (options.hideDepartment ? "" : "<td>" + esc(deptName(task.department_id)) + "</td>") + "<td>" + esc(personName(task.assignee_id)) + "</td><td>" + dateText(task.starts_on) + "</td><td>" + dateText(task.due_on, "Süresiz") + "</td><td>" + status + "</td></tr>";
  }).join("");
  const columns = options.hideDepartment ? 5 : 6;
  return '<div class="kart tablo-karti task-table-card"><table class="task-table' + (options.hideDepartment ? ' task-table-compact' : '') + '"><thead><tr><th>Görev</th>' +
    (options.hideDepartment ? "" : "<th>Departman</th>") + '<th>Sorumlu</th><th>Başlangıç</th><th>Son tarih</th><th>Durum / İşlem</th></tr></thead><tbody>' +
    (rows || '<tr><td colspan="' + columns + '" class="bos-icerik">Bu bölümde görev yok.</td></tr>') + "</tbody></table></div>";
}

function renderTasks() {
  const ownTasks = data.tasks.filter(task => task.assignee_id === data.user.id);
  const availableTasks = data.tasks.filter(task => !task.assignee_id && task.status !== "Tamamlandı");
  const otherAssignedTasks = data.tasks.filter(task => task.assignee_id && task.assignee_id !== data.user.id);
  const scopedTaskCount = ownTasks.length + availableTasks.length + otherAssignedTasks.length;
  const memberView = isMember() || isCaptain();
  const taskContent = memberView
    ? '<section class="task-department task-department-scope"><div class="task-department-heading"><div><span class="eyebrow">DEPARTMAN GÖREVLERİ</span><h3>' + esc(deptName(data.profile.department_id)) + '</h3></div><span class="task-count">' + scopedTaskCount + ' görev</span></div><div class="task-category-list">' +
      '<section class="task-category"><div class="task-category-heading"><h4>Üstlendiğim görevler</h4><span class="task-count">' + ownTasks.length + '</span></div>' + taskTable(ownTasks, { changeStatus: true, hideDepartment: true }) + '</section>' +
      '<section class="task-category"><div class="task-category-heading"><h4>Üstlenilebilir görevler</h4><span class="task-count">' + availableTasks.length + '</span></div>' + taskTable(availableTasks, { claim: true, hideDepartment: true }) + '</section>' +
      '<section class="task-category"><div class="task-category-heading"><h4>Departmandaki diğer görevler</h4><span class="task-count">' + otherAssignedTasks.length + '</span></div>' + taskTable(otherAssignedTasks, { hideDepartment: true }) + '</section></div></section>'
    : '<div class="task-departments">' + data.departments.map(department => {
        const departmentTasks = data.tasks.filter(task => task.department_id === department.id);
        return '<section class="task-department"><div class="task-department-heading"><div><span class="eyebrow">DEPARTMAN</span><h3>' + esc(department.name) + '</h3></div><span class="task-count">' + departmentTasks.length + ' görev</span></div>' +
          (departmentTasks.length ? taskTable(departmentTasks, { hideDepartment: true }) : '<p class="task-department-empty">Bu departmanda henüz görev bulunmuyor.</p>') + '</section>';
      }).join("") + '</div>';
  main.innerHTML = "<h2>Görevler</h2><p>" + (isAdmin() ? "Takım görevlerini departmanlarına göre incele." : "Kendi departmanındaki görevleri takip et, üstlen veya durumlarını güncelle.") + '</p><p id="appMessage" role="status"></p>' + taskContent;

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
