import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { supabaseConfig } from "./supabase-config.js";

const db = createClient(supabaseConfig.url, supabaseConfig.publishableKey);
const main = document.querySelector("main");
const page = location.pathname.split("/").pop() || "index.html";
const data = { user: null, profile: null, departments: [], people: [], tasks: [], announcements: [], events: [] };
const roleNames = { admin: "Ana Kaptan", captain: "Yan Kaptan", member: "Üye" };
const $ = (s, r = document) => r.querySelector(s);
const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const today = () => { const d = new Date(); return d.getFullYear() + "-" + String(d.getMonth()+1).padStart(2,"0") + "-" + String(d.getDate()).padStart(2,"0"); };
const dateText = (v, empty = "—") => { if (!v) return empty; const p = String(v).slice(0,10).split("-"); return p.length === 3 ? p[2]+"."+p[1]+"."+p[0] : esc(v); };
const admin = () => data.profile?.role === "admin";
const captain = () => data.profile?.role === "captain";
const member = () => data.profile?.role === "member";
const deptName = id => data.departments.find(x => x.id === id)?.name || "Atanmamış";
const personName = id => data.people.find(x => x.id === id)?.full_name || "Atanmamış";
function message(text, error = false) {
  let el = $("#appMessage");
  if (!el) { el = document.createElement("p"); el.id = "appMessage"; main?.prepend(el); }
  el.setAttribute("role", error ? "alert" : "status"); el.textContent = text; el.classList.toggle("hata", error);
}
function check(r) { if (r.error) throw r.error; return r.data; }
async function loadData() {
  const results = await Promise.all([
    db.from("departments").select("id,name").order("name"),
    db.from("profiles").select("id,full_name,username,role,department_id").order("full_name"),
    db.from("tasks").select("*").order("starts_on"),
    db.from("announcements").select("*").order("publish_on"),
    db.from("events").select("*").order("starts_on")
  ]);
  results.forEach(check);
  data.departments = results[0].data || [];
  data.people = results[1].data || [];
  data.tasks = results[2].data || [];
  data.announcements = results[3].data || [];
  data.events = results[4].data || [];
}
async function getProfile(id) {
  const r = await db.from("profiles").select("id,full_name,username,role,department_id").eq("id", id).maybeSingle();
  if (r.error) throw r.error;
  return r.data;
}
async function loginPage() {
  const form = $("#girisForm"), out = $("#girisMesaji");
  const { data: { session } } = await db.auth.getSession();
  if (session) {
    const p = await getProfile(session.user.id).catch(() => null);
    if (p && p.role !== "pending") { location.replace("index.html"); return; }
    await db.auth.signOut();
  }
  form?.addEventListener("submit", async e => {
    e.preventDefault(); out.textContent = "";
    const button = form.querySelector("button"); if (button) button.disabled = true;
    const result = await db.auth.signInWithPassword({ email: form.elements.email.value.trim(), password: form.elements.sifre.value });
    if (result.error) { out.textContent = "E-posta veya şifre hatalı."; if (button) button.disabled = false; return; }
    const p = await getProfile(result.data.user.id).catch(() => null);
    if (!p || p.role === "pending") {
      await db.auth.signOut(); out.textContent = "Hesabın yönetici tarafından henüz etkinleştirilmemiş.";
      if (button) button.disabled = false; return;
    }
    location.replace("index.html");
  });
}
async function passwordPage() {
  const form = $("#passwordForm"), out = $("#passwordMessage");
  const { data: { session } } = await db.auth.getSession();
  if (!session) { out.textContent = "Davet bağlantısı geçersiz veya süresi dolmuş. Yöneticinden yeni davet iste."; form.hidden = true; return; }
  form.addEventListener("submit", async e => {
    e.preventDefault();
    const pw = form.elements.password.value, confirmPw = form.elements.confirmPassword.value;
    if (pw.length < 10) { out.textContent = "Şifre en az 10 karakter olmalı."; return; }
    if (pw !== confirmPw) { out.textContent = "Şifreler eşleşmiyor."; return; }
    const r = await db.auth.updateUser({ password: pw });
    if (r.error) { out.textContent = "Şifre kaydedilemedi: " + r.error.message; return; }
    location.replace("index.html");
  });
}
function navSetup() {
  const header = $("header"); let nav = $("nav", header);
  if (!nav) { nav = document.createElement("nav"); nav.setAttribute("aria-label","Ana menü"); header.append(nav); }
  nav.innerHTML = '<ul><li><a href="index.html">Ana Sayfa</a></li><li><a href="gorevler.html">Görevler</a></li><li><a href="etkinlikler.html">Etkinlikler</a></li><li><a href="duyurular.html">Duyurular</a></li><li><a href="departmanlar.html">Departmanlar</a></li>' + (admin() ? '<li><a href="uyeler.html">Üyeler ve Kaptanlar</a></li>' : '') + '</ul>';
  nav.querySelectorAll("a").forEach(a => { if (a.getAttribute("href") === page) a.classList.add("aktif"); });
  const b = document.createElement("button"); b.className = "cikis";
  b.textContent = data.profile.full_name + " · " + (roleNames[data.profile.role] || "") + " · Çıkış";
  b.onclick = async () => { await db.auth.signOut(); location.replace("giris.html"); }; header.append(b);
}
function table(tasks, options = {}) {
  const rows = tasks.map(t => {
    const status = options.changeStatus && t.assignee_id === data.user.id
      ? '<select data-status="' + esc(t.id) + '"><option ' + (t.status === "Bekliyor" ? "selected" : "") + '>Bekliyor</option><option ' + (t.status === "Devam ediyor" ? "selected" : "") + '>Devam ediyor</option><option ' + (t.status === "Tamamlandı" ? "selected" : "") + '>Tamamlandı</option></select>'
      : esc(t.status);
    return '<tr><td>' + esc(t.title) + '</td><td>' + esc(deptName(t.department_id)) + '</td><td>' + esc(personName(t.assignee_id)) + '</td><td>' + dateText(t.starts_on) + '</td><td>' + dateText(t.due_on,"Süresiz") + '</td><td>' + status + '</td>' +
      (options.manage ? '<td class="islem-hucre"><button class="buton-ikincil" data-edit-task="' + esc(t.id) + '">Düzenle</button> <button class="buton-sil" data-delete-task="' + esc(t.id) + '">Sil</button></td>' : '') + '</tr>';
  }).join("");
  const cols = options.manage ? 7 : 6;
  return '<div class="kart tablo-karti"><table><thead><tr><th>Görev</th><th>Departman</th><th>Sorumlu</th><th>Başlangıç</th><th>Son tarih</th><th>Durum</th>' + (options.manage ? '<th>İşlem</th>' : '') + '</tr></thead><tbody>' +
    (rows || '<tr><td colspan="' + cols + '" class="bos-icerik">Henüz görev yok.</td></tr>') + '</tbody></table></div>';
}
function dashboard() {
  let tasks = data.tasks.filter(t => t.status !== "Tamamlandı");
  if (member()) tasks = tasks.filter(t => t.assignee_id === data.user.id);
  if (captain()) tasks = tasks.filter(t => t.department_id === data.profile.department_id);
  tasks.sort((a,b) => (a.due_on || "9999-12-31").localeCompare(b.due_on || "9999-12-31"));
  const events = data.events.filter(x => (!member() && !captain()) || x.department_id === null || x.department_id === data.profile.department_id).filter(x => x.ends_on >= today()).slice(0,3);
  const notices = data.announcements.filter(x => (!member() && !captain()) || x.department_id === null || x.department_id === data.profile.department_id).filter(x => x.publish_on >= today()).slice(0,3);
  const list = (arr, render, empty) => arr.length ? arr.map(render).join("") : '<li class="bos-icerik">' + empty + '</li>';
  main.innerHTML = '<div class="dashboard-welcome"><span class="eyebrow">TAKIM ÖZETİ</span><h2>Merhaba, ' + esc(data.profile.full_name) + '</h2><p>' +
    (admin() ? "Tüm takımın güncel durumu." : esc(deptName(data.profile.department_id)) + " departmanının güncel durumu.") + '</p></div><div class="dashboard-grid">' +
    '<section class="dashboard-panel"><span class="eyebrow">' + (member() ? "GÖREVLERİM" : captain() ? "DEPARTMAN GÖREVLERİ" : "YAKLAŞAN GÖREVLER") + '</span><ul>' +
    list(tasks.slice(0,3), t => '<li><strong>' + esc(t.title) + '</strong><span>' + esc(personName(t.assignee_id)) + ' · ' + esc(deptName(t.department_id)) + ' · ' + dateText(t.due_on,"Süresiz") + '</span></li>', "Bekleyen görev yok.") +
    '</ul><a class="dashboard-more" href="gorevler.html">Görevleri aç ↗</a></section>' +
    '<section class="dashboard-panel"><span class="eyebrow">YAKLAŞAN ETKİNLİKLER</span><ul>' +
    list(events, x => '<li><strong>' + esc(x.title) + '</strong><span>' + dateText(x.starts_on) + (x.ends_on !== x.starts_on ? ' – ' + dateText(x.ends_on) : '') + ' · ' + esc(x.location || "Yer belirtilmedi") + '</span></li>', "Yaklaşan etkinlik yok.") +
    '</ul><a class="dashboard-more" href="etkinlikler.html">Etkinlikleri aç ↗</a></section>' +
    '<section class="dashboard-panel"><span class="eyebrow">YAKLAŞAN DUYURULAR</span><ul>' +
    list(notices, x => '<li><strong>' + esc(x.title) + '</strong><span>' + dateText(x.publish_on) + ' · ' + esc(x.department_id ? deptName(x.department_id) : "Tüm departmanlar") + '</span></li>', "Yaklaşan duyuru yok.") +
    '</ul><a class="dashboard-more" href="duyurular.html">Duyuruları aç ↗</a></section></div>';
}
function taskForm(existing = null) {
  const slot = $("#taskFormSlot"), depts = captain() ? data.departments.filter(d => d.id === data.profile.department_id) : data.departments;
  slot.innerHTML = '<section class="kart"><h3>' + (existing ? "Görevi düzenle" : "Yeni görev ver") + '</h3><form id="taskForm"><input type="hidden" name="id">' +
    '<label>Görev adı<input name="title" required></label><label>Departman<select name="department_id" required></select></label><label>Üye<select name="assignee_id" required></select></label>' +
    '<label>Başlangıç tarihi<input type="date" name="starts_on" required></label><label>Son tarih<input type="date" name="due_on"></label>' +
    (admin() ? '<label>Durum<select name="status"><option>Bekliyor</option><option>Devam ediyor</option><option>Tamamlandı</option></select></label>' : '') +
    '<div class="form-islemleri"><button>Kaydet</button><button type="button" id="cancelTask" class="buton-ikincil" ' + (existing ? '' : 'hidden') + '>Vazgeç</button></div></form></section>';
  const f = $("#taskForm"), dep = f.elements.department_id, person = f.elements.assignee_id;
  dep.innerHTML = depts.map(d => '<option value="' + esc(d.id) + '">' + esc(d.name) + '</option>').join("");
  const fill = () => {
    const ps = data.people.filter(p => p.department_id === dep.value && ["member","captain"].includes(p.role));
    person.innerHTML = ps.map(p => '<option value="' + esc(p.id) + '">' + esc(p.full_name) + '</option>').join("");
  };
  dep.onchange = fill; fill();
  if (existing) {
    f.elements.id.value = existing.id; f.elements.title.value = existing.title; dep.value = existing.department_id; fill();
    person.value = existing.assignee_id || ""; f.elements.starts_on.value = existing.starts_on;
    f.elements.due_on.value = existing.due_on || ""; if (f.elements.status) f.elements.status.value = existing.status;
  } else f.elements.starts_on.value = today();
  $("#cancelTask").onclick = renderTasks;
  f.onsubmit = async e => {
    e.preventDefault();
    const id = f.elements.id.value, payload = { title:f.elements.title.value.trim(), department_id:dep.value, assignee_id:person.value, starts_on:f.elements.starts_on.value || today(), due_on:f.elements.due_on.value || null };
    if (admin()) payload.status = f.elements.status.value;
    const result = id ? await db.from("tasks").update(payload).eq("id",id) : await db.from("tasks").insert({ ...payload, status:payload.status || "Bekliyor", created_by:data.user.id });
    if (result.error) { message("Görev kaydedilemedi: " + result.error.message,true); return; }
    await loadData(); renderTasks(); message("Görev kaydedildi.");
  };
}
function renderTasks() {
  const own = data.tasks.filter(t => t.assignee_id === data.user.id);
  const other = data.tasks.filter(t => t.department_id === data.profile.department_id && t.assignee_id !== data.user.id);
  const list = admin() ? data.tasks : captain() ? data.tasks.filter(t => t.department_id === data.profile.department_id) : own;
  main.innerHTML = '<h2>Görevler</h2><p>' + (admin() ? "Bütün departmanların görevleri." : captain() ? esc(deptName(data.profile.department_id)) + " departmanının görevleri." : "Kendi görevlerin ve departmanındaki diğer görevler.") + '</p>' +
    '<p id="appMessage" role="status"></p><section id="taskFormSlot"></section>' +
    (member() ? '<section class="gorev-bolumu"><h3>Görevlerim</h3><div id="ownTasks">' + table(own,{changeStatus:true}) + '</div><h3>' + esc(deptName(data.profile.department_id)) + ' departmanındaki diğer görevler</h3>' + table(other) + '</section>' : '<div id="taskTable">' + table(list,{manage:admin()}) + '</div>');
  if (admin() || captain()) taskForm();
  $("#taskTable")?.addEventListener("click", async e => {
    const edit = e.target.closest("[data-edit-task]"), del = e.target.closest("[data-delete-task]");
    if (edit) { const item = data.tasks.find(t => t.id === edit.dataset.editTask); if (item) taskForm(item); }
    if (del) {
      const item = data.tasks.find(t => t.id === del.dataset.deleteTask);
      if (!item || !confirm("Bu görev silinsin mi?")) return;
      const r = await db.from("tasks").delete().eq("id",item.id);
      if (r.error) { message("Görev silinemedi: " + r.error.message,true); return; }
      await loadData(); renderTasks(); message("Görev silindi.");
    }
  });
  $("#ownTasks")?.addEventListener("change", async e => {
    const select = e.target.closest("[data-status]"); if (!select) return;
    const r = await db.from("tasks").update({status:select.value}).eq("id",select.dataset.status);
    if (r.error) { message("Durum değiştirilemedi: " + r.error.message,true); return; }
    await loadData(); renderTasks();
  });
}
function renderDepartments() {
  main.innerHTML = '<h2>Departmanlar</h2><p>Takım departmanları ve üyeleri.</p>' +
    (admin() ? '<section class="kart"><form id="deptForm"><label>Departman adı<input name="name" required></label><button>Departman ekle</button></form></section>' : '') +
    '<p id="appMessage" role="status"></p><ul id="departmanListesi">' + data.departments.map(d => {
      const ps = data.people.filter(p => p.department_id === d.id), cs = ps.filter(p => p.role === "captain").map(p => esc(p.full_name)), ms = ps.filter(p => p.role === "member").map(p => esc(p.full_name));
      return '<li class="kart"><strong>' + esc(d.name) + '</strong><p>Yan kaptan: ' + (cs.join(", ") || "Atanmamış") + '</p><p>Üyeler: ' + (ms.join(", ") || (admin() ? "Henüz üye yok" : "Üye listesi yönetici erişiminde")) + '</p>' +
        (admin() ? '<button class="buton-ikincil" data-edit-dept="' + esc(d.id) + '">Adını düzenle</button> <button class="buton-sil" data-delete-dept="' + esc(d.id) + '">Sil</button>' : '') + '</li>';
    }).join("") + '</ul>';
  $("#deptForm")?.addEventListener("submit", async e => {
    e.preventDefault(); const r = await db.from("departments").insert({name:e.currentTarget.elements.name.value.trim()});
    if (r.error) { message("Departman eklenemedi: " + r.error.message,true); return; }
    await loadData(); renderDepartments(); message("Departman eklendi.");
  });
  $("#departmanListesi").addEventListener("click", async e => {
    const edit = e.target.closest("[data-edit-dept]"), del = e.target.closest("[data-delete-dept]");
    if (edit) {
      const d = data.departments.find(x => x.id === edit.dataset.editDept), name = prompt("Yeni departman adı:",d?.name || "");
      if (!d || !name?.trim()) return;
      const r = await db.from("departments").update({name:name.trim()}).eq("id",d.id);
      if (r.error) { message("Ad değiştirilemedi: " + r.error.message,true); return; }
      await loadData(); renderDepartments(); message("Departman adı güncellendi.");
    }
    if (del) {
      const d = data.departments.find(x => x.id === del.dataset.deleteDept);
      if (!d || !confirm(d.name + " silinsin mi? Kullanılıyorsa silinemez.")) return;
      const r = await db.from("departments").delete().eq("id",d.id);
      if (r.error) { message("Departman silinemedi: " + r.error.message,true); return; }
      await loadData(); renderDepartments(); message("Departman silindi.");
    }
  });
}
async function manageMember(body) {
  const result = await db.functions.invoke("manage-team-member",{body});
  if (result.error) {
    let text = result.error.message;
    try { const details = await result.error.context?.json(); if (details?.error) text = details.error; } catch {}
    throw new Error(text);
  }
  if (result.data?.error) throw new Error(result.data.error);
}
function renderMembers() {
  if (!admin()) { main.innerHTML = "<h2>Bu sayfaya yalnızca ana kaptan erişebilir.</h2>"; return; }
  main.innerHTML = '<h2>Üyeler ve kaptanlar</h2><p>Yeni üyeye e-posta daveti gider; üye kendi şifresini belirler.</p>' +
    '<section class="kart"><h3 id="memberTitle">Yeni kullanıcı davet et</h3><form id="memberForm"><input name="id" type="hidden">' +
    '<label>Ad soyad<input name="full_name" required></label><label>Kullanıcı adı<input name="username"></label><label>E-posta<input name="email" type="email" required></label>' +
    '<label>Rol<select name="role"><option value="member">Üye</option><option value="captain">Yan kaptan</option></select></label><label>Departman<select name="department_id" required></select></label>' +
    '<div class="uye-form-islemleri"><button id="memberSave">Davet gönder</button><button type="button" class="buton-ikincil" id="memberCancel" hidden>Vazgeç</button></div></form><p id="memberMsg" role="status"></p></section>' +
    '<div class="kart"><table><thead><tr><th>Ad</th><th>Kullanıcı adı</th><th>Rol</th><th>Departman</th><th>İşlem</th></tr></thead><tbody id="memberRows"></tbody></table></div>';
  const f = $("#memberForm");
  f.elements.department_id.innerHTML = data.departments.map(d => '<option value="' + esc(d.id) + '">' + esc(d.name) + '</option>').join("");
  $("#memberRows").innerHTML = data.people.map(p => '<tr><td>' + esc(p.full_name) + '</td><td>' + esc(p.username || "—") + '</td><td><span class="rozet">' + esc(roleNames[p.role] || "Beklemede") + '</span></td><td>' + esc(deptName(p.department_id)) + '</td><td class="islem-hucre">' +
    (p.role === "admin" ? "Yönetici hesabı" : '<button class="buton-ikincil" data-edit-member="' + esc(p.id) + '">Düzenle</button> <button class="buton-sil" data-delete-member="' + esc(p.id) + '">Sil</button>') + '</td></tr>').join("") || '<tr><td colspan="5">Henüz üye eklenmemiş.</td></tr>';
  const reset = () => { f.reset(); f.elements.id.value=""; f.elements.email.disabled=false; f.elements.email.required=true; $("#memberTitle").textContent="Yeni kullanıcı davet et"; $("#memberSave").textContent="Davet gönder"; $("#memberCancel").hidden=true; };
  $("#memberCancel").onclick = reset;
  f.onsubmit = async e => {
    e.preventDefault(); const id=f.elements.id.value;
    const body = {action:id ? "update" : "invite", id:id || undefined, full_name:f.elements.full_name.value.trim(), username:f.elements.username.value.trim() || null, role:f.elements.role.value, department_id:f.elements.department_id.value, email:id ? undefined : f.elements.email.value.trim(), redirect_to:new URL("set-password.html",location.href).toString()};
    $("#memberSave").disabled=true;
    try { await manageMember(body); await loadData(); renderMembers(); message(id ? "Üye güncellendi." : "Davet e-postası gönderildi."); }
    catch (err) { $("#memberMsg").textContent="İşlem yapılamadı: " + err.message; }
    finally { if ($("#memberSave")) $("#memberSave").disabled=false; }
  };
  $("#memberRows").addEventListener("click", async e => {
    const edit=e.target.closest("[data-edit-member]"), del=e.target.closest("[data-delete-member]");
    if (edit) {
      const p=data.people.find(x=>x.id===edit.dataset.editMember); if(!p)return;
      f.elements.id.value=p.id; f.elements.full_name.value=p.full_name; f.elements.username.value=p.username || ""; f.elements.role.value=p.role; f.elements.department_id.value=p.department_id || "";
      f.elements.email.value=""; f.elements.email.disabled=true; f.elements.email.required=false; $("#memberTitle").textContent="Üye bilgilerini düzenle"; $("#memberSave").textContent="Değişiklikleri kaydet"; $("#memberCancel").hidden=false;
      f.scrollIntoView({behavior:"smooth",block:"center"});
    }
    if (del) {
      const p=data.people.find(x=>x.id===del.dataset.deleteMember); if(!p || !confirm(p.full_name+" hesabı silinsin mi?"))return;
      try { await manageMember({action:"delete",id:p.id}); await loadData(); renderMembers(); message("Üye silindi."); }
      catch(err) { message("Üye silinemedi: "+err.message,true); }
    }
  });
}
function renderContent(kind) {
  const notice = kind === "announcement", tableName = notice ? "announcements" : "events", items = notice ? data.announcements : data.events;
  const canWrite = admin() || captain();
  const depts = captain() ? data.departments.filter(d=>d.id===data.profile.department_id) : data.departments;
  main.innerHTML = '<h2>' + (notice ? "Duyurular" : "Etkinlikler") + '</h2><p id="appMessage" role="status"></p>' +
    (canWrite ? '<section class="kart"><h3 id="contentTitle">Yeni ' + (notice ? "duyuru" : "etkinlik") + ' ekle</h3><form id="contentForm"><input name="id" type="hidden">' +
      '<label>Başlık<input name="title" required></label>' +
      (notice ? '<label>Duyuru metni<textarea name="body" required rows="4"></textarea></label><label>Tarih<input name="publish_on" type="date" required></label>' :
        '<label>Açıklama<textarea name="description" rows="3"></textarea></label><label>Yer<input name="location"></label><label>Saat<input name="starts_at" type="time"></label><label>Başlangıç tarihi<input name="starts_on" type="date" required></label><label>Bitiş tarihi<input name="ends_on" type="date" required></label>') +
      '<label>Departman<select name="department_id" required></select></label><div class="form-islemleri"><button>Kaydet</button><button type="button" id="cancelContent" class="buton-ikincil" hidden>Vazgeç</button></div></form></section>' : '') +
    '<section><h3>Paylaşılan ' + (notice ? "duyurular" : "etkinlikler") + '</h3><div id="contentList"></div></section>';
  const f=$("#contentForm");
  if(f) {
    f.elements.department_id.innerHTML=(admin()?'<option value="">Tüm departmanlar</option>':"")+depts.map(d=>'<option value="'+esc(d.id)+'">'+esc(d.name)+'</option>').join("");
    if(notice)f.elements.publish_on.value=today(); else {f.elements.starts_on.value=today();f.elements.ends_on.value=today();}
    const reset=()=>{f.reset();f.elements.id.value="";$("#contentTitle").textContent="Yeni "+(notice?"duyuru":"etkinlik")+" ekle";$("#cancelContent").hidden=true;if(notice)f.elements.publish_on.value=today();else{f.elements.starts_on.value=today();f.elements.ends_on.value=today();}};
    $("#cancelContent").onclick=reset;
    f.onsubmit=async e=>{
      e.preventDefault();const id=f.elements.id.value, dep=f.elements.department_id.value || null;let payload;
      if(notice)payload={title:f.elements.title.value.trim(),body:f.elements.body.value.trim(),department_id:dep,publish_on:f.elements.publish_on.value};
      else {if(f.elements.ends_on.value<f.elements.starts_on.value){message("Bitiş tarihi başlangıçtan önce olamaz.",true);return;}
        payload={title:f.elements.title.value.trim(),description:f.elements.description.value.trim(),location:f.elements.location.value.trim(),starts_at:f.elements.starts_at.value||null,starts_on:f.elements.starts_on.value,ends_on:f.elements.ends_on.value,department_id:dep};}
      const r=id?await db.from(tableName).update(payload).eq("id",id):await db.from(tableName).insert({...payload,created_by:data.user.id});
      if(r.error){message("Kaydedilemedi: "+r.error.message,true);return;}
      await loadData();renderContent(kind);message("Kaydedildi.");
    };
  }
  const sorted=[...items].sort((a,b)=>(notice?a.publish_on:a.starts_on).localeCompare(notice?b.publish_on:b.starts_on));
  $("#contentList").innerHTML=sorted.length?sorted.map(x=>{
    const editable=admin()||(captain()&&x.department_id===data.profile.department_id), dep=x.department_id?deptName(x.department_id):"Tüm departmanlar";
    const details=notice?'<p>'+esc(x.body)+'</p><p>Departman: '+esc(dep)+' · Tarih: '+dateText(x.publish_on)+'</p>':
      '<p>'+esc(x.description||"")+'</p><p>Yer: '+esc(x.location||"Belirtilmedi")+(x.starts_at?" · Saat: "+esc(String(x.starts_at).slice(0,5)):"")+'</p><p>Departman: '+esc(dep)+' · '+dateText(x.starts_on)+' – '+dateText(x.ends_on)+'</p>';
    return '<article><h4>'+esc(x.title)+'</h4>'+details+(editable?'<button class="buton-ikincil" data-edit-content="'+esc(x.id)+'">Düzenle</button> <button class="buton-sil" data-delete-content="'+esc(x.id)+'">Sil</button>':"")+'</article>';
  }).join(""):"<p>Henüz içerik eklenmemiş.</p>";
  $("#contentList").addEventListener("click",async e=>{
    const edit=e.target.closest("[data-edit-content]"),del=e.target.closest("[data-delete-content]");
    if(edit&&f){const x=items.find(i=>i.id===edit.dataset.editContent);if(!x)return;f.elements.id.value=x.id;f.elements.title.value=x.title;f.elements.department_id.value=x.department_id||"";
      if(notice){f.elements.body.value=x.body;f.elements.publish_on.value=x.publish_on;}else{f.elements.description.value=x.description||"";f.elements.location.value=x.location||"";f.elements.starts_at.value=x.starts_at||"";f.elements.starts_on.value=x.starts_on;f.elements.ends_on.value=x.ends_on;}
      $("#contentTitle").textContent=(notice?"Duyuru":"Etkinlik")+" düzenle";$("#cancelContent").hidden=false;f.scrollIntoView({behavior:"smooth",block:"center"});}
    if(del){const x=items.find(i=>i.id===del.dataset.deleteContent);if(!x||!confirm("Bu içerik silinsin mi?"))return;const r=await db.from(tableName).delete().eq("id",x.id);if(r.error){message("Silinemedi: "+r.error.message,true);return;}await loadData();renderContent(kind);message("Silindi.");}
  });
}
async function init() {
  if(page==="giris.html"){await loginPage();return;}
  if(page==="set-password.html"){await passwordPage();return;}
  if(page==="kaptan.html"||page==="uye.html"){location.replace("index.html");return;}
  const {data:{session},error}=await db.auth.getSession();if(error)throw error;
  if(!session){location.replace("giris.html");return;}
  data.user=session.user;data.profile=await getProfile(session.user.id);
  if(!data.profile||data.profile.role==="pending"){await db.auth.signOut();main.innerHTML='<h2>Hesap beklemede</h2><p>Yönetici hesabını henüz etkinleştirmedi.</p><a href="giris.html">Giriş sayfası</a>';return;}
  await loadData();navSetup();
  if(page==="index.html")dashboard();
  else if(page==="gorevler.html")renderTasks();
  else if(page==="departmanlar.html")renderDepartments();
  else if(page==="uyeler.html")renderMembers();
  else if(page==="duyurular.html")renderContent("announcement");
  else if(page==="etkinlikler.html")renderContent("event");
  else location.replace("index.html");
}
init().catch(e=>{if(main)main.innerHTML="<h2>Portal açılamadı</h2><p>Supabase bağlantısı kurulamadı: "+esc(e.message||e)+"</p><p>İnternet bağlantını ve proje ayarlarını kontrol et.</p>";});