import { $, data, dateText, db, deptName, esc, isAdmin, isCaptain, loadData, main, message, startApp, today } from "../core.js";

function renderContent(kind) {
  const isAnnouncement = kind === "announcement";
  const tableName = isAnnouncement ? "announcements" : "events";
  const items = isAnnouncement ? data.announcements : data.events;
  const canWrite = isAdmin() || isCaptain();
  const departments = isCaptain() ? data.departments.filter(department => department.id === data.profile.department_id) : data.departments;
  const formFields = isAnnouncement
    ? '<div class="announcement-fields"><label>Başlık<input name="title" required></label><label>Tarih<input name="publish_on" type="date" required></label><label>Departman<select name="department_id" required></select></label><div class="form-islemleri announcement-actions"><button>Kaydet</button><button type="button" id="cancelContent" class="buton-ikincil" hidden>Vazgeç</button></div></div><label class="announcement-body">Duyuru metni<textarea name="body" required rows="7"></textarea></label>'
    : '<label class="event-title">Başlık<input name="title" required></label><label class="event-department">Departman<select name="department_id" required></select></label><label class="event-description">Açıklama<textarea name="description" rows="4"></textarea></label><label class="event-location">Yer<input name="location"></label><label class="event-time">Saat<input name="starts_at" type="time"></label><label class="event-start">Başlangıç tarihi<input name="starts_on" type="date" required></label><label class="event-end">Bitiş tarihi<input name="ends_on" type="date" required></label><div class="form-islemleri event-actions"><button>Kaydet</button><button type="button" id="cancelContent" class="buton-ikincil" hidden>Vazgeç</button></div>';

  main.innerHTML = "<h2>" + (isAnnouncement ? "Duyurular" : "Etkinlikler") + '</h2><p id="appMessage" role="status"></p>' +
    (canWrite ? '<section class="kart"><h3 id="contentTitle">Yeni ' + (isAnnouncement ? "duyuru" : "etkinlik") + '</h3><form id="contentForm" class="' + (isAnnouncement ? "announcement-form" : "event-form") + '"><input name="id" type="hidden">' + formFields + '</form></section>' : "") +
    "<section><h3>Paylaşılan " + (isAnnouncement ? "duyurular" : "etkinlikler") + '</h3><div id="contentList"></div></section>';
  const form = $("#contentForm");
  if (form) {
    form.elements.department_id.innerHTML = (isAdmin() ? '<option value="">Tüm departmanlar</option>' : "") +
      departments.map(department => '<option value="' + esc(department.id) + '">' + esc(department.name) + "</option>").join("");
    form.elements.department_id.required = !isAdmin();
    if (isAnnouncement) form.elements.publish_on.value = today();
    else {
      form.elements.starts_on.value = today();
      form.elements.ends_on.value = today();
    }
    const reset = () => {
      form.reset();
      form.elements.id.value = "";
      $("#contentTitle").textContent = "Yeni " + (isAnnouncement ? "duyuru" : "etkinlik") + " ekle";
      $("#cancelContent").hidden = true;
      if (isAnnouncement) form.elements.publish_on.value = today();
      else {
        form.elements.starts_on.value = today();
        form.elements.ends_on.value = today();
      }
    };
    $("#cancelContent").onclick = reset;
    form.onsubmit = async event => {
      event.preventDefault();
      const id = form.elements.id.value;
      const departmentId = form.elements.department_id.value || null;
      let payload;
      if (isAnnouncement) {
        payload = {
          title: form.elements.title.value.trim(),
          body: form.elements.body.value.trim(),
          department_id: departmentId,
          publish_on: form.elements.publish_on.value
        };
      } else {
        if (form.elements.ends_on.value < form.elements.starts_on.value) {
          message("Bitiş tarihi başlangıçtan önce olamaz.", true);
          return;
        }
        payload = {
          title: form.elements.title.value.trim(),
          description: form.elements.description.value.trim(),
          location: form.elements.location.value.trim(),
          starts_at: form.elements.starts_at.value || null,
          starts_on: form.elements.starts_on.value,
          ends_on: form.elements.ends_on.value,
          department_id: departmentId
        };
      }
      const result = id
        ? await db.from(tableName).update(payload).eq("id", id)
        : await db.from(tableName).insert({ ...payload, created_by: data.user.id });
      if (result.error) {
        message("Kaydedilemedi: " + result.error.message, true);
        return;
      }
      await loadData();
      renderContent(kind);
      message("Kaydedildi.");
    };
  }
  const sorted = [...items].sort((a, b) => (isAnnouncement ? a.publish_on : a.starts_on).localeCompare(isAnnouncement ? b.publish_on : b.starts_on));
  $("#contentList").innerHTML = sorted.length ? sorted.map(item => {
    const editable = isAdmin() || (isCaptain() && item.department_id === data.profile.department_id);
    const department = item.department_id ? deptName(item.department_id) : "Tüm departmanlar";
    const details = isAnnouncement
      ? "<p>" + esc(item.body) + "</p><p>Departman: " + esc(department) + " · Tarih: " + dateText(item.publish_on) + "</p>"
      : "<p>" + esc(item.description || "") + "</p><p>Yer: " + esc(item.location || "Belirtilmedi") + (item.starts_at ? " · Saat: " + esc(String(item.starts_at).slice(0, 5)) : "") + "</p><p>Departman: " + esc(department) + " · " + dateText(item.starts_on) + " – " + dateText(item.ends_on) + "</p>";
    return "<article><h4>" + esc(item.title) + "</h4>" + details +
      (editable ? '<button class="buton-ikincil" data-edit-content="' + esc(item.id) + '">Düzenle</button> <button class="buton-sil" data-delete-content="' + esc(item.id) + '">Sil</button>' : "") + "</article>";
  }).join("") : "<p>Henüz içerik eklenmemiş.</p>";
  $("#contentList").addEventListener("click", async event => {
    const edit = event.target.closest("[data-edit-content]");
    const remove = event.target.closest("[data-delete-content]");
    if (edit && form) {
      const item = items.find(entry => entry.id === edit.dataset.editContent);
      if (!item) return;
      form.elements.id.value = item.id;
      form.elements.title.value = item.title;
      form.elements.department_id.value = item.department_id || "";
      if (isAnnouncement) {
        form.elements.body.value = item.body;
        form.elements.publish_on.value = item.publish_on;
      } else {
        form.elements.description.value = item.description || "";
        form.elements.location.value = item.location || "";
        form.elements.starts_at.value = item.starts_at || "";
        form.elements.starts_on.value = item.starts_on;
        form.elements.ends_on.value = item.ends_on;
      }
      $("#contentTitle").textContent = (isAnnouncement ? "Duyuru" : "Etkinlik") + " düzenle";
      $("#cancelContent").hidden = false;
      form.scrollIntoView({ behavior: "smooth", block: "center" });
    }
    if (remove) {
      const item = items.find(entry => entry.id === remove.dataset.deleteContent);
      if (!item || !confirm("Bu içerik silinsin mi?")) return;
      const result = await db.from(tableName).delete().eq("id", item.id);
      if (result.error) {
        message("Silinemedi: " + result.error.message, true);
        return;
      }
      await loadData();
      renderContent(kind);
      message("Silindi.");
    }
  });
}

export async function init(kind) {
  if (await startApp(["departments", kind === "announcement" ? "announcements" : "events"])) renderContent(kind);
}
