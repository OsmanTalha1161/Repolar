import { $, data, dateText, db, deptName, esc, isAdmin, isCaptain, loadData, main, message, roleNames, startApp, today } from "../core.js";

let activeDepartmentId = "";
let selectedPersonId = "";

function renderManagement() {
  const isTeamManager = isAdmin();
  const isDepartmentManager = isCaptain();
  const pageTitle = isTeamManager ? "Takım Yönetimi" : "Departman Yönetimi";
  document.title = pageTitle + " | Takım Yönetim Portalı";
  const people = data.people.filter(person => person.role !== "admin" && !person.invite_pending &&
    (isTeamManager ? (!activeDepartmentId || person.department_id === activeDepartmentId) : person.department_id === data.profile.department_id));
  if (!people.some(person => person.id === selectedPersonId)) selectedPersonId = people[0]?.id || "";
  const selectedPerson = people.find(person => person.id === selectedPersonId);
  const tasks = selectedPerson ? data.tasks.filter(task => task.assignee_id === selectedPerson.id)
    .sort((a, b) => (b.starts_on || "").localeCompare(a.starts_on || "")) : [];
  const visibleOpenTasks = data.tasks.filter(task => !task.assignee_id && task.status !== "Tamamlandı" && (isTeamManager ? (!activeDepartmentId || task.department_id === activeDepartmentId) : task.department_id === data.profile.department_id));
  const departments = isTeamManager ? data.departments : data.departments.filter(item => item.id === data.profile.department_id);
  const departmentSelect = isTeamManager
    ? '<label class="department-filter">Departman<select id="managementDepartment"><option value="">Tüm departmanlar</option>' + data.departments.map(item => '<option value="' + esc(item.id) + '" ' + (activeDepartmentId === item.id ? "selected" : "") + '>' + esc(item.name) + '</option>').join("") + '</select></label>'
    : '<div class="department-filter"><span>Departman</span><strong>' + esc(deptName(data.profile.department_id)) + '</strong></div>';
  const canManageTasks = isTeamManager || isDepartmentManager;

  main.innerHTML = '<div class="management-heading"><div><span class="eyebrow">ÜYE VE GÖREV TAKİBİ</span><h2>' + pageTitle + '</h2><p>' +
    (isTeamManager ? "Tüm departmanlardaki üyeleri ve görevleri yönet." : "Yalnızca kendi departmanındaki üyeleri ve görevleri yönet.") +
    '</p></div>' + departmentSelect + '</div><p id="appMessage" role="status"></p><div class="management-layout"><aside class="management-members"><div class="management-section-title"><span class="eyebrow">EKİP ÜYELERİ</span><span class="member-count">' + people.length + '</span></div>' +
    '<div id="managementPeople">' + (people.length ? people.map(person => '<button type="button" class="management-person ' + (person.id === selectedPersonId ? "selected" : "") + '" data-person="' + esc(person.id) + '" aria-pressed="' + (person.id === selectedPersonId) + '"><span class="person-avatar">' +
      esc(person.full_name.trim().split(/\s+/).map(part => part[0]).slice(0, 2).join("").toLocaleUpperCase("tr")) + '</span><span class="person-summary"><strong>' + esc(person.full_name) + '</strong><small>' + esc(roleNames[person.role] || "Üye") + (isTeamManager && !activeDepartmentId ? " · " + esc(deptName(person.department_id)) : "") + '</small></span><span class="person-arrow">›</span></button>').join("") : '<p class="empty-panel">Bu departmanda henüz üye yok.</p>') + '</div></aside>' +
    '<section class="management-detail" aria-live="polite">' + (selectedPerson ? '<div class="selected-person-heading"><div><span class="eyebrow">SEÇİLİ ÜYE</span><h3>' + esc(selectedPerson.full_name) + '</h3><p>' + esc(roleNames[selectedPerson.role] || "Üye") + ' · ' + esc(deptName(selectedPerson.department_id)) + '</p></div><span class="rozet">' + tasks.length + ' görev</span></div>' +
      '<div class="member-task-list"><div class="management-section-title"><span class="eyebrow">GÖREVLER VE TARİHLER</span></div>' + (tasks.length ? tasks.map(task => '<article class="member-task"><div class="member-task-top"><div><h4>' + esc(task.title) + '</h4><p class="task-dates">Başlangıç: ' + dateText(task.starts_on) + ' <span>·</span> Son tarih: ' + dateText(task.due_on, "Süresiz") + '</p></div><span class="task-status status-' + (task.status === "Tamamlandı" ? "done" : task.status === "Devam ediyor" ? "active" : "waiting") + '">' + esc(task.status) + '</span></div>' +
        '<p class="member-task-description">' + (task.description ? esc(task.description) : '<span class="yardimci-metin">Görev açıklaması eklenmemiş.</span>') + '</p>' + (isTeamManager ? '<div class="task-actions"><button type="button" class="buton-ikincil" data-edit-task="' + esc(task.id) + '">Düzenle</button><button type="button" class="buton-sil" data-delete-task="' + esc(task.id) + '">Sil</button></div>' : "") + '</article>').join("") : '<p class="empty-panel">Bu üyeye atanmış görev bulunmuyor.</p>') + '</div>' +
      '</section>' : '<section class="management-detail empty-detail"><span class="eyebrow">ÜYE DETAYI</span><h3>Bir üye seç</h3><p>Görevlerini ve tarihlerini burada görüntüleyebilirsin.</p></section>') + '</div>' +
    (canManageTasks ? '<section class="management-task-form"><h3 id="managementFormTitle">Yeni görev oluştur</h3><p>Üyeye atayabilir veya herkesin üstlenebilmesi için sorumlu seçmeden bırakabilirsin.</p><form id="managementTaskForm"><input type="hidden" name="id"><label>Görev adı<input name="title" required></label><label>Departman<select name="department_id" required></select></label><label class="form-wide">Görev açıklaması<textarea name="description" rows="3" placeholder="Görev kapsamı ve beklenen çıktı"></textarea></label><label>Sorumlu<select name="assignee_id"></select></label><label>Başlangıç tarihi<input type="date" name="starts_on" required></label><label>Son tarih<input type="date" name="due_on"></label>' +
      (isTeamManager ? '<label>Durum<select name="status"><option>Bekliyor</option><option>Devam ediyor</option><option>Tamamlandı</option></select></label>' : "") + '<div class="form-islemleri form-wide"><button id="managementSave">Görevi kaydet</button><button type="button" id="managementCancel" class="buton-ikincil" hidden>Vazgeç</button></div></form></section>' : "") +
    '<section class="management-open-tasks"><div class="management-section-title"><span class="eyebrow">ÜSTLENİLMEYİ BEKLEYEN GÖREVLER</span><span class="member-count">' + visibleOpenTasks.length + '</span></div>' +
      (visibleOpenTasks.length ? visibleOpenTasks.map(task => '<article class="member-task"><div class="member-task-top"><div><h4>' + esc(task.title) + '</h4><p class="task-dates">' + (isTeamManager && !activeDepartmentId ? esc(deptName(task.department_id)) + ' · ' : "") + 'Başlangıç: ' + dateText(task.starts_on) + ' <span>·</span> Son tarih: ' + dateText(task.due_on, "Süresiz") + '</p></div><span class="task-status status-waiting">' + esc(task.status) + '</span></div><p class="member-task-description">' + (task.description ? esc(task.description) : '<span class="yardimci-metin">Görev açıklaması eklenmemiş.</span>') + '</p>' + (isTeamManager ? '<div class="task-actions"><button type="button" class="buton-ikincil" data-edit-task="' + esc(task.id) + '">Düzenle</button><button type="button" class="buton-sil" data-delete-task="' + esc(task.id) + '">Sil</button></div>' : "") + '</article>').join("") : '<p class="empty-panel">Şu anda üstlenilmeyi bekleyen görev yok.</p>') + '</section>';

  $("#managementDepartment")?.addEventListener("change", event => {
    activeDepartmentId = event.target.value;
    selectedPersonId = "";
    renderManagement();
  });
  $("#managementPeople").addEventListener("click", event => {
    const button = event.target.closest("[data-person]");
    if (!button) return;
    selectedPersonId = button.dataset.person;
    renderManagement();
  });

  const form = $("#managementTaskForm");
  if (form) {
    const departmentField = form.elements.department_id;
    const assigneeField = form.elements.assignee_id;
    departmentField.innerHTML = departments.map(item => '<option value="' + esc(item.id) + '">' + esc(item.name) + '</option>').join("");
    const fillAssignees = (chosenId = "") => {
      const eligible = data.people.filter(person => person.department_id === departmentField.value && !person.invite_pending && ["member", "captain"].includes(person.role));
      assigneeField.innerHTML = '<option value="">Herkes üstlenebilir</option>' + eligible.map(person => '<option value="' + esc(person.id) + '">' + esc(person.full_name) + '</option>').join("");
      assigneeField.value = chosenId || "";
    };
    const preferredDept = selectedPerson?.department_id || activeDepartmentId || departments[0]?.id || "";
    departmentField.value = preferredDept;
    fillAssignees(selectedPerson?.department_id === preferredDept ? selectedPerson.id : "");
    departmentField.onchange = () => fillAssignees();
    form.elements.starts_on.value = today();
    $("#managementCancel").onclick = renderManagement;
    form.onsubmit = async event => {
      event.preventDefault();
      const id = form.elements.id.value;
      const payload = {
        title: form.elements.title.value.trim(),
        description: form.elements.description.value.trim(),
        department_id: departmentField.value,
        assignee_id: assigneeField.value || null,
        starts_on: form.elements.starts_on.value || today(),
        due_on: form.elements.due_on.value || null
      };
      if (isTeamManager) payload.status = form.elements.status.value;
      $("#managementSave").disabled = true;
      const result = id
        ? await db.from("tasks").update(payload).eq("id", id)
        : await db.from("tasks").insert({ ...payload, status: payload.status || "Bekliyor", created_by: data.user.id });
      if (result.error) {
        message("Görev kaydedilemedi: " + result.error.message, true);
        if ($("#managementSave")) $("#managementSave").disabled = false;
        return;
      }
      await loadData();
      renderManagement();
      message(id ? "Görev güncellendi." : payload.assignee_id ? "Görev üyeye atandı." : "Görev üstlenilmeye açıldı.");
    };
  }

  main.onclick = async event => {
    const edit = event.target.closest("[data-edit-task]");
    const remove = event.target.closest("[data-delete-task]");
    if (edit && form && isTeamManager) {
      const task = data.tasks.find(item => item.id === edit.dataset.editTask);
      if (!task) return;
      form.elements.id.value = task.id;
      form.elements.title.value = task.title;
      form.elements.description.value = task.description || "";
      form.elements.department_id.value = task.department_id;
      form.elements.assignee_id.innerHTML = '<option value="">Herkes üstlenebilir</option>' + data.people.filter(person => person.department_id === task.department_id && !person.invite_pending && ["member", "captain"].includes(person.role)).map(person => '<option value="' + esc(person.id) + '">' + esc(person.full_name) + '</option>').join("");
      form.elements.assignee_id.value = task.assignee_id || "";
      form.elements.starts_on.value = task.starts_on;
      form.elements.due_on.value = task.due_on || "";
      if (form.elements.status) form.elements.status.value = task.status;
      $("#managementFormTitle").textContent = "Görevi düzenle";
      $("#managementSave").textContent = "Değişiklikleri kaydet";
      $("#managementCancel").hidden = false;
      form.scrollIntoView({ behavior: "smooth", block: "center" });
    }
    if (remove && isTeamManager) {
      const task = data.tasks.find(item => item.id === remove.dataset.deleteTask);
      if (!task || !confirm("'" + task.title + "' görevi silinsin mi?")) return;
      const result = await db.from("tasks").delete().eq("id", task.id);
      if (result.error) {
        message("Görev silinemedi: " + result.error.message, true);
        return;
      }
      await loadData();
      renderManagement();
      message("Görev silindi.");
    }
  };
}

export async function init() {
  if (!await startApp(["departments", "people", "tasks"])) return;
  if (!isAdmin() && !isCaptain()) {
    location.replace("index.html");
    return;
  }
  const requestedDepartment = new URLSearchParams(location.search).get("departman") || "";
  activeDepartmentId = isAdmin() && data.departments.some(item => item.id === requestedDepartment) ? requestedDepartment :
    isAdmin() ? "" : (data.profile.department_id || "");
  renderManagement();
}