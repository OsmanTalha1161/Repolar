import { $, data, db, deptName, esc, isAdmin, loadData, main, message, roleNames, startApp } from "../core.js";

async function manageMember(body) {
  const result = await db.manageMember(body);
  if (result.error) {
    let text = result.error.message;
    try {
      const details = await result.error.context?.json();
      if (details?.error) text = details.error;
    } catch {}
    throw new Error(text);
  }
  if (result.data?.error) throw new Error(result.data.error);
  return result.data;
}

function showInviteLink(url) {
  const box = $("#memberMsg");
  if (!box) return;
  box.replaceChildren();
  const note = document.createElement("p");
  note.textContent = "E-posta gönderilmedi. Bu bağlantıyı 24 saat içinde üyeye kendin ilet. Üyenin açabilmesi için sunucu bilgisayarındaki adresi kullanın.";
  const link = document.createElement("textarea");
  link.className = "invite-link";
  link.readOnly = true;
  link.rows = 3;
  link.value = url;
  const copy = document.createElement("button");
  copy.type = "button";
  copy.className = "buton-ikincil";
  copy.textContent = "Bağlantıyı kopyala";
  copy.addEventListener("click", async () => {
    try {
      if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(link.value);
      else {
        link.focus();
        link.select();
        document.execCommand("copy");
      }
      copy.textContent = "Kopyalandı";
    } catch {
      link.focus();
      link.select();
      copy.textContent = "Bağlantıyı seçip kopyala";
    }
  });
  box.append(note, link, copy);
}

function personCard(person, departmentLabel = deptName(person.department_id)) {
  const role = roleNames[person.role] || "Üye";
  const actions = isAdmin() && person.role !== "admin"
    ? '<div class="hierarchy-actions">' +
      (person.invite_pending ? '<span class="rozet">Davet bekliyor</span><button type="button" class="buton-ikincil" data-resend-member="' + esc(person.id) + '">Linki yenile</button>' : "") +
      '<button type="button" class="buton-ikincil" data-edit-member="' + esc(person.id) + '">Düzenle</button><button type="button" class="buton-sil" data-delete-member="' + esc(person.id) + '">Sil</button></div>'
    : "";
  return '<article class="hierarchy-person"><div class="hierarchy-person-heading"><strong>' + esc(person.full_name) + '</strong><span class="rozet">' + esc(person.invite_pending ? "Davet bekliyor" : role) + '</span></div><p>' +
    esc(person.username || "Kullanıcı adı yok") + '</p>' + (departmentLabel ? '<small>' + esc(departmentLabel) + '</small>' : "") + actions + '</article>';
}

function roleGroup(title, people, emptyText) {
  return '<div class="hierarchy-role"><h4>' + title + '</h4><div class="hierarchy-people">' +
    (people.length ? people.map(person => personCard(person, "")).join("") : '<p class="hierarchy-empty">' + emptyText + '</p>') + '</div></div>';
}

function renderHierarchy(people) {
  const leaders = people.filter(person => person.role === "admin");
  return '<div id="memberHierarchy" class="team-hierarchy">' +
    (leaders.length ? '<section class="hierarchy-root"><span class="eyebrow">TAKIM LİDERLİĞİ</span><div class="hierarchy-people">' + leaders.map(person => personCard(person, "Tüm takım")).join("") + '</div></section>' : "") +
    data.departments.map(department => {
      const captains = people.filter(person => person.role === "captain" && person.department_id === department.id);
      const members = people.filter(person => person.role === "member" && person.department_id === department.id);
      return '<section class="hierarchy-department"><div class="hierarchy-department-heading"><span class="eyebrow">DEPARTMAN</span><h3>' + esc(department.name) + '</h3></div><div class="hierarchy-department-roles">' +
        roleGroup("Yan Kaptanlar", captains, "Yan kaptan atanmamış.") + roleGroup("Üyeler", members, "Bu departmanda üye yok.") + '</div></section>';
    }).join("") + '</div>';
}

function renderMembers() {
  main.innerHTML = "<h2>Üyeler ve kaptanlar</h2><p>" +
    (isAdmin()
      ? "Departman hiyerarşisini görüntüleyip kullanıcı hesaplarını yönetebilirsin."
      : "Tüm departmanlardaki yan kaptanları ve üyeleri görüntüleyebilirsin.") + "</p>" +
    (isAdmin() ? '<div class="page-actions"><button type="button" id="memberNewButton">＋ Yeni üye</button></div><dialog id="memberModal" class="portal-modal" aria-labelledby="memberTitle"><div class="portal-modal-content"><div class="portal-modal-header"><div><span class="eyebrow">TAKIM HESAPLARI</span><h3 id="memberTitle">Yeni kullanıcı davet et</h3></div><button type="button" class="portal-modal-close buton-ikincil" id="memberClose" aria-label="Pencereyi kapat">×</button></div><form id="memberForm"><input name="id" type="hidden">' +
      '<label>Ad soyad<input name="full_name" required></label><label>Kullanıcı adı<input name="username"></label><label>E-posta<input name="email" type="email" required></label>' +
      '<label>Rol<select name="role"><option value="member">Üye</option><option value="captain">Yan kaptan</option></select></label><label class="member-department-field">Departman<select name="department_id" required></select></label>' +
      '<div class="uye-form-islemleri"><button id="memberSave">Davet linki oluştur</button><button type="button" class="buton-ikincil" id="memberCancel">Vazgeç</button></div></form><div id="memberMsg" role="status"></div></div></dialog>' : "") +
    renderHierarchy(data.people.filter(person => isAdmin() || !person.invite_pending));

  if (!isAdmin()) return;
  const form = $("#memberForm");
  const modal = $("#memberModal");
  form.elements.department_id.innerHTML = data.departments.map(department => '<option value="' + esc(department.id) + '">' + esc(department.name) + "</option>").join("");
  const reset = () => {
    form.reset();
    form.elements.id.value = "";
    form.elements.email.disabled = false;
    form.elements.email.required = true;
    form.hidden = false;
    $("#memberTitle").textContent = "Yeni kullanıcı davet et";
    $("#memberSave").textContent = "Davet linki oluştur";
    $("#memberMsg").replaceChildren();
  };
  const closeModal = () => {
    reset();
    modal.close();
  };
  $("#memberNewButton").onclick = () => {
    reset();
    modal.showModal();
    form.elements.full_name.focus();
  };
  $("#memberCancel").onclick = closeModal;
  $("#memberClose").onclick = closeModal;
  modal.addEventListener("click", event => {
    if (event.target === modal) closeModal();
  });
  modal.addEventListener("close", () => {
    if (!form.isConnected) return;
    form.hidden = false;
    reset();
  });
  form.onsubmit = async event => {
    event.preventDefault();
    const id = form.elements.id.value;
    const body = {
      action: id ? "update" : "invite",
      id: id || undefined,
      full_name: form.elements.full_name.value.trim(),
      username: form.elements.username.value.trim() || null,
      role: form.elements.role.value,
      department_id: form.elements.department_id.value,
      email: id ? undefined : form.elements.email.value.trim()
    };
    $("#memberSave").disabled = true;
    try {
      const result = await manageMember(body);
      await loadData();
      renderMembers();
      if (result?.invite_url) {
        $("#memberForm").hidden = true;
        $("#memberTitle").textContent = "Davet bağlantısı hazır";
        showInviteLink(result.invite_url);
        $("#memberModal").showModal();
      }
      else message(id ? "Üye güncellendi." : "İşlem tamamlandı.");
    } catch (error) {
      $("#memberMsg").textContent = "İşlem yapılamadı: " + error.message;
    } finally {
      if ($("#memberSave")) $("#memberSave").disabled = false;
    }
  };
  $("#memberHierarchy").addEventListener("click", async event => {
    const edit = event.target.closest("[data-edit-member]");
    const remove = event.target.closest("[data-delete-member]");
    const renew = event.target.closest("[data-resend-member]");
    if (renew) {
      try {
        const result = await manageMember({ action: "resend", id: renew.dataset.resendMember });
        showInviteLink(result.invite_url);
      } catch (error) {
        message("Davet linki yenilenemedi: " + error.message, true);
      }
    }
    if (edit) {
      const person = data.people.find(item => item.id === edit.dataset.editMember);
      if (!person) return;
      form.elements.id.value = person.id;
      form.elements.full_name.value = person.full_name;
      form.elements.username.value = person.username || "";
      form.elements.role.value = person.role;
      form.elements.department_id.value = person.department_id || "";
      form.elements.email.value = "";
      form.elements.email.disabled = true;
      form.elements.email.required = false;
      form.hidden = false;
      $("#memberMsg").replaceChildren();
      $("#memberTitle").textContent = "Üye bilgilerini düzenle";
      $("#memberSave").textContent = "Değişiklikleri kaydet";
      modal.showModal();
      form.elements.full_name.focus();
    }
    if (remove) {
      const person = data.people.find(item => item.id === remove.dataset.deleteMember);
      if (!person || !confirm(person.full_name + " hesabı silinsin mi?")) return;
      try {
        await manageMember({ action: "delete", id: person.id });
        await loadData();
        renderMembers();
        message("Üye silindi.");
      } catch (error) {
        message("Üye silinemedi: " + error.message, true);
      }
    }
  });
}

export async function init() {
  if (await startApp(["departments", "people"])) renderMembers();
}
