import { $, db } from "../core.js";

export async function init() {
  const form = $("#passwordForm");
  const output = $("#passwordMessage");
  const token = new URLSearchParams(location.search).get("token");
  const validation = token ? await db.auth.validateInvite(token) : { data: { valid: false }, error: null };
  if (!validation.data?.valid) {
    output.textContent = "Davet bağlantısı geçersiz veya süresi dolmuş. Yöneticinden yeni davet iste.";
    form.hidden = true;
    return;
  }
  form.addEventListener("submit", async event => {
    event.preventDefault();
    const password = form.elements.password.value;
    const confirmation = form.elements.confirmPassword.value;
    if (password.length < 10) {
      output.textContent = "Şifre en az 10 karakter olmalı.";
      return;
    }
    if (password !== confirmation) {
      output.textContent = "Şifreler eşleşmiyor.";
      return;
    }
    const result = await db.auth.acceptInvite({ token, password });
    if (result.error) {
      output.textContent = "Şifre kaydedilemedi: " + result.error.message;
      return;
    }
    location.replace("index.html");
  });
}
