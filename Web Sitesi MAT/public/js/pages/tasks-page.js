import { $, data, dateText, db, deptName, esc, isAdmin, isCaptain, isMember, loadData, main, message, personName, startApp, today } from "../core.js";

function taskTable(tasks, options = {}) {
  const rows = tasks.map(task => {
    const status = options.changeStatus && task.assignee_id === data.user.id
      ? '<select data-status="' + esc(task.id) + '"><option ' + (task.status === "Bekliyor" ? "selected" : "") + '>Bekliyor</option><option ' + (task.status === "Devam ediyor" ? "selected" : "") + '>Devam ediyor</option><option ' + (task.status === "Tamamlandı" ? "selected" : "") + ">Tamamlandı</option></select>"
      : esc(task.status);
    return "<tr><td>" + esc(task.title) + "</td><td>" + esc(deptName(task.department_id)) + "</td><td>" + esc(personName(task.assignee_id)) + "</td><td>" + dateText(task.starts_on) + "</td><td>" + dateText(task.due_on, "Süresiz") + "</td><td>" + status + "</td>" +
      (options.manage ? '<td class="islem-hucre"><button class="buton-ikincil" data-edit-task="' + esc(task.id) + '">Düzenle</button> <button class="buton-sil" data-delete-task="' + esc(task.id) + '">Sil</button></td>' : "") + "</tr>";
  }).join("");
  const columns = options.manage ? 7 : 6;
  return '<div class="kart tablo-karti"><table><thead><tr><th>Görev</th><th>Departman</th><th>Sorumlu</th><th>Başlangıç</th><th>Son tarih</th><th>Durum</th>' +
    (options.manage ? "<th>İşlem</th>" : "") + "</tr></thead><tbody>" +
    (rows || '<tr><td colspan="' + columns + '" class="bos-icerik">Henüz görev yok.</td></tr>') + "</tbody></table></div>";
}

function taskForm(existing = null) {
  const slot = $("#taskFormSlot");
  const departments = isCaptain() ? data.departments.filter(department => department.id === data.profile.department_id) : data.departments;
  slot.innerHTML = '<section class="kart"><h3>' + (existing ? "Görevi düzenle" : "Yeni görev ver") + '</h3><form id="taskForm"><input type="hidden" name="id">' +
    '<label>Görev adı<input name="title" required></label><label>Departman<select name="department_id" required></select></label><label>Üye<select name="assignee_id" required></select></label>' +
    '<label>Başlangıç tarihi<input type="date" name="starts_on" required></label><label>Son tarih<input type="date" name="due_on"></label>' +
    (isAdmin() ? '<label>Durum<select name="status"><option>Bekliyor</option><option>Devam ediyor</option><option>Tamamlandı</option></select></label>' : "") +
    '<div class="form-islemleri"><button>Kaydet</button><button type="button" id="cancelTask" class="buton-ikincil" ' + (existing ? "" : "hidden") + ">Vazgeç</button></div></form></section>";
  const form = $("#taskForm");
  const departmentSelect = form.elements.department_id;
  const personSelect = form.elements.assignee_id;
  departmentSelect.innerHTML = departments.map(department => '<option value="' + esc(department.id) + '">' + esc(department.name) + "</option>").join("");
  const fillPeople = () => {
    const people = data.people.filter(person => person.department_id === departmentSelect.value && !person.invite_pending && ["member", "captain"].includes(person.role));
    personSelect.innerHTML = people.map(person => '<option value="' + esc(person.id) + '">' + esc(person.full_name) + "</option>").join("");
  };
  departmentSelect.onchange = fillPeople;
  fillPeople();
  if (existing) {
    form.elements.id.value = existing.id;
    form.elements.title.value = existing.title;
    departmentSelect.value = existing.department_id;
    fillPeople();
    personSelect.value = existing.assignee_id || "";
    form.elements.starts_on.value = existing.starts_on;
    form.elements.due_on.value = existing.due_on || "";
    if (form.elements.status) form.elements.status.value = existing.status;
  } else {
    form.elements.starts_on.value = today();
  }
  $("#cancelTask").onclick = renderTasks;
  form.onsubmit = async event => {
    event.preventDefault();
    const id = form.elements.id.value;
    const payload = {
      title: form.elements.title.value.trim(),
      department_id: departmentSelect.value,
      assignee_id: personSelect.value,
      starts_on: form.elements.starts_on.value || today(),
      due_on: form.elements.due_on.value || null
    };
    if (isAdmin()) payload.status = form.elements.status.value;
    const result = id
      ? await db.from("tasks").update(payload).eq("id", id)
      : await db.from("tasks").insert({ ...payload, status: payload.status || "Bekliyor", created_by: data.user.id });
    if (result.error) {
      message("Görev kaydedilemedi: " + result.error.message, true);
      return;
    }
    await loadData();
    renderTasks();
    message("Görev kaydedildi.");
  };
}

function renderTasks() {
  const ownTasks = data.tasks.filter(task => task.assignee_id === data.user.id);
  const otherTasks = data.tasks.filter(task => task.department_id === data.profile.department_id && task.assignee_id !== data.user.id);
  const visibleTasks = isAdmin()
    ? data.tasks
    : isCaptain()
      ? data.tasks.filter(task => task.department_id === data.profile.department_id)
      : ownTasks;
  main.innerHTML = "<h2>Görevler</h2><p>" +
    (isAdmin() ? "Bütün departmanların görevleri." : isCaptain() ? esc(deptName(data.profile.department_id)) + " departmanının görevleri." : "Kendi görevlerin ve departmanındaki diğer görevler.") + "</p>" +
    '<p id="appMessage" role="status"></p><section id="taskFormSlot"></section>' +
    (isMember()
      ? '<section class="gorev-bolumu"><h3>Görevlerim</h3><div id="ownTasks">' + taskTable(ownTasks, { changeStatus: true }) + "</div><h3>" + esc(deptName(data.profile.department_id)) + " departmanındaki diğer görevler</h3>" + taskTable(otherTasks) + "</section>"
      : '<div id="taskTable">' + taskTable(visibleTasks, { manage: isAdmin() }) + "</div>");
  if (isAdmin() || isCaptain()) taskForm();
  $("#taskTable")?.addEventListener("click", async event => {
    const edit = event.target.closest("[data-edit-task]");
    const remove = event.target.closest("[data-delete-task]");
    if (edit) {
      const item = data.tasks.find(task => task.id === edit.dataset.editTask);
      if (item) taskForm(item);
    }
    if (remove) {
      const item = data.tasks.find(task => task.id === remove.dataset.deleteTask);
      if (!item || !confirm("Bu görev silinsin mi?")) return;
      const result = await db.from("tasks").delete().eq("id", item.id);
      if (result.error) {
        message("Görev silinemedi: " + result.error.message, true);
        return;
      }
      await loadData();
      renderTasks();
      message("Görev silindi.");
    }
  });
  $("#ownTasks")?.addEventListener("change", async event => {
    const select = event.target.closest("[data-status]");
    if (!select) return;
    const result = await db.from("tasks").update({ status: select.value }).eq("id", select.dataset.status);
    if (result.error) {
      message("Durum değiştirilemedi: " + result.error.message, true);
      return;
    }
    await loadData();
    renderTasks();
  });
}

export async function init() {
  if (await startApp(["departments", "people", "tasks"])) renderTasks();
}
