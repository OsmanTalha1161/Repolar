const page = location.pathname.split("/").pop() || "index.html";

const pageLoaders = {
  "giris.html": () => import("./pages/login-page.js"),
  "set-password.html": () => import("./pages/password-page.js"),
  "index.html": () => import("./pages/dashboard-page.js"),
  "gorevler.html": () => import("./pages/tasks-page.js"),
  "departmanlar.html": () => import("./pages/departments-page.js"),
  "takim-yonetimi.html": () => import("./pages/team-management-page.js"),
  "uyeler.html": () => import("./pages/members-page.js"),
  "duyurular.html": () => import("./pages/content-page.js").then(module => ({ init: () => module.init("announcement") })),
  "etkinlikler.html": () => import("./pages/content-page.js").then(module => ({ init: () => module.init("event") }))
};

if (page === "kaptan.html" || page === "uye.html") {
  location.replace("index.html");
} else if (!pageLoaders[page]) {
  location.replace("index.html");
} else {
  try {
    const pageModule = await pageLoaders[page]();
    await pageModule.init();
  } catch (error) {
    const main = document.querySelector("main");
    if (main) {
      const heading = document.createElement("h2");
      heading.textContent = "Portal açılamadı";
      const message = document.createElement("p");
      message.textContent = "Yerel sunucuya bağlanılamadı: " + (error?.message || error);
      const hint = document.createElement("p");
      hint.textContent = "Sunucu bilgisayarında portalın çalıştığından emin ol.";
      main.replaceChildren(heading, message, hint);
    }
  }
}
