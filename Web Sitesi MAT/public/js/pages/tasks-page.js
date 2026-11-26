import { $, data, dateText, db, deptName, esc, isAdmin, isCaptain, isMember, loadData, main, message, personName, startApp } from "../core.js";

function taskTable(tasks, options = {}) {
  const rows = tasks.map(task => {
    let status = esc(task.status);
    if (options.changeStatus && task.assignee_id === data.user.id) {
      status = '<select data-status="' + esc(task.id) + '" aria-label="' + esc(task.title) + ' görev durumu"><option ' + (task.status === "Bekliyor" ? "selected" : "") + '>Bekliyor</option><option ' + (task.status === "Devam ediyor" ? "selected" : "") + '>Devam ediyor</option><option ' + (task.status === "Tamamlandı" ? "selected" : "") + ">Tamamlandı</option></select>";
    } else if (options.claim && !task.assignee_id) {
      status = '<button type="button" class="buton-ikincil claim-task" data-claim-task="' + esc(task.id) + '">Görevi üstlen</button>';
    }
    return "<tr><td><strong>" + esc(task.title) + "</strong>" + (task.description ? "<br><span class=\"yardimci-metin\">" + esc(task.description) + "</span>" : "") + "</td><td>" + esc(deptName(task.department_id)) + "</td><td>" + esc(personName(task.assignee_id)) + "</td><td>" + dateText(task.starts_on) + "</td><td>" + dateText(task.due_on, "Süresiz") + "</td><td>" + status + "</td></tr>";
  }).join("");
  return '<div class="kart tablo-karti"><table><thead><tr><th>Görev</th><th>Departman</th><th>Sorumlu</th><th>Başlangıç</th><th>Son tarih</th><th>Durum / İşlem</th></tr></thead><tbody>' +
    (rows || '<tr><td colspan="6" class="bos-icerik">Bu bölümde görev yok.</td></tr>') + "</tbody></table></div>";
}

function renderTasks() {
  const ownTasks = data.tasks.filter(task => task.assignee_id === data.user.id);
  const availableTasks = data.tasks.filter(task => !task.assignee_id && task.status !== "Tamamlandı");
  const otherAssignedTasks = data.tasks.filter(task => task.assignee_id && task.assignee_id !== data.user.id);
  main.innerHTML = "<h2>Görevler</h2><p>Görevlerini takip et veya departmanında üstlenilmeyi bekleyen bir görevi al.</p>" + '<p id="appMessage" role="status"></p>' +
    (isMember() || isCaptain()
      ? '<section class="gorev-bolumu"><h3>Üstlendiğim görevler</h3>' + taskTable(ownTasks, { changeStatus: true }) +
        '<h3>Üstlenilebilir görevler</h3>' + taskTable(availableTasks, { claim: true }) +
        '<h3>Departmandaki diğer görevler</h3>' + taskTable(otherAssignedTasks) + '</section>'
      : '<section class="gorev-bolumu"><h3>' + (isAdmin() ? "Tüm takım görevleri" : "Görevlerim") + '</h3>' + taskTable(isAdmin() ? data.tasks : ownTasks) + '</section>');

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