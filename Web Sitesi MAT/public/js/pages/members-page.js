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

function renderMembers() {
  if (!isAdmin()) {
    main.innerHTML = "<h2>Bu sayfaya yalnızca ana kaptan erişebilir.</h2>";
    return;
  }
  main.innerHTML = '<h2>Üyeler ve kaptanlar</h2><p>Yeni üyeye e-posta yerine paylaşabileceğin bir davet bağlantısı oluşturulur. Başka bilgisayardaki üye kullanacaksa bu sayfayı önce sunucu bilgisayarının ağ adresiyle aç.</p>' +
    '<section class="kart"><h3 id="memberTitle">Yeni kullanıcı davet et</h3><form id="memberForm"><input name="id" type="hidden">' +
    '<label>Ad soyad<input name="full_name" required></label><label>Kullanıcı adı<input name="username"></label><label>E-posta<input name="email" type="email" required></label>' +
    '<label>Rol<select name="role"><option value="member">Üye</option><option value="captain">Yan kaptan</option></select></label><label>Departman<select name="department_id" required></select></label>' +
    '<div class="uye-form-islemleri"><button id="memberSave">Davet linki oluştur</button><button type="button" class="buton-ikincil" id="memberCancel" hidden>Vazgeç</button></div></form><p id="memberMsg" role="status"></p></section>' +
    '<div class="kart"><table><thead><tr><th>Ad</th><th>Kullanıcı adı</th><th>Rol</th><th>Departman</th><th>İşlem</th></tr></thead><tbody id="memberRows"></tbody></table></div>';
  const form = $("#memberForm");
  form.elements.department_id.innerHTML = data.departments.map(department => '<option value="' + esc(department.id) + '">' + esc(department.name) + "</option>").join("");
  $("#memberRows").innerHTML = data.people.map(person => "<tr><td>" + esc(person.full_name) + "</td><td>" + esc(person.username || "—") + '</td><td><span class="rozet">' + esc(roleNames[person.role] || "Beklemede") + "</span></td><td>" + esc(deptName(person.department_id)) + '</td><td class="islem-hucre">' +
    (person.role === "admin" ? "Yönetici hesabı" : (person.invite_pending ? '<span class="rozet">Davet bekliyor</span> <button class="buton-ikincil" data-resend-member="' + esc(person.id) + '">Linki yenile</button> ' : "") +
      '<button class="buton-ikincil" data-edit-member="' + esc(person.id) + '">Düzenle</button> <button class="buton-sil" data-delete-member="' + esc(person.id) + '">Sil</button>') + "</td></tr>").join("") ||
    '<tr><td colspan="5">Henüz üye eklenmemiş.</td></tr>';
  const reset = () => {
    form.reset();
    form.elements.id.value = "";
    form.elements.email.disabled = false;
    form.elements.email.required = true;
    $("#memberTitle").textContent = "Yeni kullanıcı davet et";
    $("#memberSave").textContent = "Davet linki oluştur";
    $("#memberCancel").hidden = true;
  };
  $("#memberCancel").onclick = reset;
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
      if (result?.invite_url) showInviteLink(result.invite_url);
      else message(id ? "Üye güncellendi." : "İşlem tamamlandı.");
    } catch (error) {
      $("#memberMsg").textContent = "İşlem yapılamadı: " + error.message;
    } finally {
      if ($("#memberSave")) $("#memberSave").disabled = false;
    }
  };
  $("#memberRows").addEventListener("click", async event => {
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
      $("#memberTitle").textContent = "Üye bilgilerini düzenle";
      $("#memberSave").textContent = "Değişiklikleri kaydet";
      $("#memberCancel").hidden = false;
      form.scrollIntoView({ behavior: "smooth", block: "center" });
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
