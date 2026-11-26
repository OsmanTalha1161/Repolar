import { createClient } from "./local-api.js";

export const db = createClient();
export const main = document.querySelector("main");
export const data = { user: null, profile: null, departments: [], people: [], tasks: [], announcements: [], events: [] };
export const roleNames = { admin: "Ana Kaptan", captain: "Yan Kaptan", member: "Üye" };
const allResources = ["departments", "people", "tasks", "announcements", "events"];
let activeResources = allResources;
export const $ = (selector, root = document) => root.querySelector(selector);
export const esc = value => String(value ?? "").replace(/[&<>"']/g, character => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
})[character]);
export const today = () => {
  const date = new Date();
  return date.getFullYear() + "-" + String(date.getMonth() + 1).padStart(2, "0") + "-" + String(date.getDate()).padStart(2, "0");
};
export const dateText = (value, empty = "—") => {
  if (!value) return empty;
  const parts = String(value).slice(0, 10).split("-");
  return parts.length === 3 ? parts[2] + "." + parts[1] + "." + parts[0] : esc(value);
};
export const isAdmin = () => data.profile?.role === "admin";
export const isCaptain = () => data.profile?.role === "captain";
export const isMember = () => data.profile?.role === "member";
export const deptName = id => data.departments.find(department => department.id === id)?.name || "Atanmamış";
export const personName = id => data.people.find(person => person.id === id)?.full_name || "Atanmamış";

export function message(text, error = false) {
  let element = $("#appMessage");
  if (!element) {
    element = document.createElement("p");
    element.id = "appMessage";
    main?.prepend(element);
  }
  element.setAttribute("role", error ? "alert" : "status");
  element.textContent = text;
  element.classList.toggle("hata", error);
}

export function check(result) {
  if (result.error) throw result.error;
  return result.data;
}

export async function loadData(resources = activeResources) {
  const queries = {
    departments: db.from("departments").select("id,name").order("name"),
    people: db.from("profiles").select("id,full_name,username,role,department_id,invite_pending").order("full_name"),
    tasks: db.from("tasks").select("*").order("starts_on"),
    announcements: db.from("announcements").select("*").order("publish_on"),
    events: db.from("events").select("*").order("starts_on")
  };
  const results = await Promise.all(resources.map(resource => queries[resource]));
  results.forEach(check);
  resources.forEach((resource, index) => {
    data[resource] = results[index].data || [];
  });
}

export async function getProfile(id) {
  const result = await db.from("profiles").select("id,full_name,username,role,department_id").eq("id", id).maybeSingle();
  if (result.error) throw result.error;
  return result.data;
}

function setupNavigation() {
  const header = $("header");
  let nav = $("nav", header);
  if (!nav) {
    nav = document.createElement("nav");
    nav.setAttribute("aria-label", "Ana menü");
    header.append(nav);
  }
  const managementLink = isAdmin()
    ? '<li><a href="takim-yonetimi.html">Takım Yönetimi</a></li>'
    : isCaptain() ? '<li><a href="takim-yonetimi.html">Departman Yönetimi</a></li>' : "";
  const links = '<ul><li><a href="index.html">Ana Sayfa</a></li><li><a href="gorevler.html">Görevler</a></li><li><a href="etkinlikler.html">Etkinlikler</a></li><li><a href="duyurular.html">Duyurular</a></li>' + managementLink + '<li><a href="uyeler.html">Üyeler ve Kaptanlar</a></li></ul>';
  nav.innerHTML = links;
  const currentPage = location.pathname.split("/").pop() || "index.html";
  nav.querySelectorAll("a").forEach(link => {
    if (link.getAttribute("href") === currentPage) link.classList.add("aktif");
  });
  const logout = document.createElement("button");
  logout.className = "cikis";
  logout.textContent = data.profile.full_name + " · " + (roleNames[data.profile.role] || "") + " · Çıkış";
  logout.onclick = async () => {
    await db.auth.signOut();
    location.replace("giris.html");
  };
  header.append(logout);
}

export async function startApp(resources = allResources) {
  activeResources = resources;
  const sessionResult = await db.auth.getSession();
  if (sessionResult.error) throw sessionResult.error;
  const session = sessionResult.data?.session;
  if (!session) {
    location.replace("giris.html");
    return false;
  }
  data.user = session.user;
  data.profile = await getProfile(session.user.id);
  if (!data.profile) {
    await db.auth.signOut();
    main.innerHTML = '<h2>Hesap bilgisi bulunamadı</h2><p>Yöneticiden hesabını kontrol etmesini iste.</p><a href="giris.html">Giriş sayfası</a>';
    return false;
  }
  await loadData();
  setupNavigation();
  return true;
}
