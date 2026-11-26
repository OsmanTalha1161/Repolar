import { data, dateText, deptName, esc, isAdmin, isCaptain, isMember, main, personName, startApp, today } from "../core.js";

function renderDashboard() {
  let tasks = data.tasks.filter(task => task.status !== "Tamamlandı");
  if (isMember()) tasks = tasks.filter(task => task.assignee_id === data.user.id);
  if (isCaptain()) tasks = tasks.filter(task => task.department_id === data.profile.department_id);
  tasks.sort((a, b) => (a.due_on || "9999-12-31").localeCompare(b.due_on || "9999-12-31"));
  const events = data.events.filter(item => item.ends_on >= today());
  const notices = data.announcements.filter(item => item.publish_on >= today());
  const list = (items, renderItem, empty) => items.length
    ? items.map(renderItem).join("")
    : '<li class="bos-icerik">' + empty + "</li>";

  const stats = '<section class="dashboard-stats" aria-label="Takım özeti kartları"><article class="stat-card"><span>Açık görev</span><strong>' + tasks.length + '</strong><small>Tamamlanmayı bekleyen</small></article><article class="stat-card"><span>Yaklaşan etkinlik</span><strong>' + events.length + '</strong><small>Takvimde planlanan</small></article><article class="stat-card"><span>Aktif duyuru</span><strong>' + notices.length + '</strong><small>Görüntüleyebileceğin duyurular</small></article></section>';
  main.innerHTML = '<div class="dashboard-welcome"><span class="eyebrow">TAKIM ÖZETİ</span><h2>Merhaba, ' + esc(data.profile.full_name) + "</h2><p>" +
    (isAdmin() ? "Tüm takımın güncel durumu." : esc(deptName(data.profile.department_id)) + " departmanının güncel durumu.") + '</p></div>' + stats + '<div class="dashboard-grid">' +
    '<section class="dashboard-panel"><span class="eyebrow">' + (isMember() ? "GÖREVLERİM" : isCaptain() ? "DEPARTMAN GÖREVLERİ" : "YAKLAŞAN GÖREVLER") + "</span><ul>" +
    list(tasks.slice(0, 3), task => '<li><strong>' + esc(task.title) + "</strong><span>" + esc(personName(task.assignee_id)) + " · " + esc(deptName(task.department_id)) + " · " + dateText(task.due_on, "Süresiz") + "</span></li>", "Bekleyen görev yok.") +
    '</ul><a class="dashboard-more" href="gorevler.html">Görevleri aç ↗</a></section>' +
    '<section class="dashboard-panel"><span class="eyebrow">YAKLAŞAN ETKİNLİKLER</span><ul>' +
    list(events.slice(0, 3), item => '<li><strong>' + esc(item.title) + "</strong><span>" + dateText(item.starts_on) + (item.ends_on !== item.starts_on ? " – " + dateText(item.ends_on) : "") + " · " + esc(item.location || "Yer belirtilmedi") + "</span></li>", "Yaklaşan etkinlik yok.") +
    '</ul><a class="dashboard-more" href="etkinlikler.html">Etkinlikleri aç ↗</a></section>' +
    '<section class="dashboard-panel"><span class="eyebrow">YAKLAŞAN DUYURULAR</span><ul>' +
    list(notices.slice(0, 3), item => '<li><strong>' + esc(item.title) + "</strong><span>" + dateText(item.publish_on) + " · " + esc(item.department_id ? deptName(item.department_id) : "Tüm departmanlar") + "</span></li>", "Yaklaşan duyuru yok.") +
    '</ul><a class="dashboard-more" href="duyurular.html">Duyuruları aç ↗</a></section></div>';
}

export async function init() {
  if (await startApp(["departments", "people", "tasks", "announcements", "events"])) renderDashboard();
}
