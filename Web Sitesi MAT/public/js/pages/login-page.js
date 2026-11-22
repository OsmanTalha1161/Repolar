import { $, db, getProfile } from "../core.js";

export async function init() {
  const form = $("#girisForm");
  const output = $("#girisMesaji");
  const setupLink = $("#ilkKurulum");
  const setup = await db.auth.setupStatus();
  if (setupLink) setupLink.hidden = !setup.data?.needed;
  const sessionResult = await db.auth.getSession();
  const session = sessionResult.data?.session;
  if (session) {
    const profile = await getProfile(session.user.id).catch(() => null);
    if (profile) {
      location.replace("index.html");
      return;
    }
    await db.auth.signOut();
  }
  form?.addEventListener("submit", async event => {
    event.preventDefault();
    output.textContent = "";
    const button = form.querySelector("button");
    if (button) button.disabled = true;
    const result = await db.auth.signInWithPassword({
      email: form.elements.email.value.trim(),
      password: form.elements.sifre.value
    });
    if (result.error) {
      output.textContent = result.error.message || "E-posta veya şifre hatalı.";
      if (button) button.disabled = false;
      return;
    }
    const profile = await getProfile(result.data.user.id).catch(() => null);
    if (!profile) {
      await db.auth.signOut();
      output.textContent = "Hesap bilgisi bulunamadı. Yöneticiye ulaş.";
      if (button) button.disabled = false;
      return;
    }
    location.replace("index.html");
  });
}
