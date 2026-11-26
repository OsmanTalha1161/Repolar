import { $, data, db, esc, isAdmin, loadData, main, message, startApp } from "../core.js";

function renderDepartments() {
  main.innerHTML = "<h2>Departmanlar</h2><p>Bir departmanı seçerek o departmandaki üyeleri ve görevleri açabilirsin.</p>" +
    (isAdmin() ? '<section class="kart"><form id="deptForm"><label>Departman adı<input name="name" required></label><button>Departman ekle</button></form></section>' : "") +
    '<p id="appMessage" role="status"></p><ul id="departmanListesi">' + data.departments.map(department => {
      const visible = isAdmin() || department.id === data.profile.department_id;
      const people = visible ? data.people.filter(person => person.department_id === department.id && !person.invite_pending) : [];
      const captains = people.filter(person => person.role === "captain").map(person => esc(person.full_name));
      const members = people.filter(person => person.role === "member").map(person => esc(person.full_name));
      return '<li class="kart"><strong>' + esc(department.name) + '</strong><p>Yan kaptan: ' + (visible ? (captains.join(", ") || "Atanmamış") : "Üye listesi erişiminde değil") + '</p><p>Üyeler: ' +
        (visible ? (members.join(", ") || "Henüz üye yok") : "Üye listesi erişiminde değil") + '</p><a class="department-link" href="takim-yonetimi.html?departman=' + encodeURIComponent(department.id) + '">Departmanı aç ↗</a>' +
        (isAdmin() ? '<div class="department-actions"><button class="buton-ikincil" data-edit-dept="' + esc(department.id) + '">Adını düzenle</button> <button class="buton-sil" data-delete-dept="' + esc(department.id) + '">Sil</button></div>' : "") + "</li>";
    }).join("") + "</ul>";
  $("#deptForm")?.addEventListener("submit", async event => {
    event.preventDefault();
    const result = await db.from("departments").insert({ name: event.currentTarget.elements.name.value.trim() });
    if (result.error) {
      message("Departman eklenemedi: " + result.error.message, true);
      return;
    }
    await loadData();
    renderDepartments();
    message("Departman eklendi.");
  });
  $("#departmanListesi").addEventListener("click", async event => {
    const edit = event.target.closest("[data-edit-dept]");
    const remove = event.target.closest("[data-delete-dept]");
    if (edit) {
      const department = data.departments.find(item => item.id === edit.dataset.editDept);
      const name = prompt("Yeni departman adı:", department?.name || "");
      if (!department || !name?.trim()) return;
      const result = await db.from("departments").update({ name: name.trim() }).eq("id", department.id);
      if (result.error) {
        message("Ad değiştirilemedi: " + result.error.message, true);
        return;
      }
      await loadData();
      renderDepartments();
      message("Departman adı güncellendi.");
    }
    if (remove) {
      const department = data.departments.find(item => item.id === remove.dataset.deleteDept);
      if (!department || !confirm(department.name + " silinsin mi? Kullanılıyorsa silinemez.")) return;
      const result = await db.from("departments").delete().eq("id", department.id);
      if (result.error) {
        message("Departman silinemedi: " + result.error.message, true);
        return;
      }
      await loadData();
      renderDepartments();
      message("Departman silindi.");
    }
  });
}

export async function init() {
  if (await startApp(["departments", "people"])) renderDepartments();
}