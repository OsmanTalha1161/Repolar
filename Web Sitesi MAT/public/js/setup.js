import { createClient } from "./local-api.js";

const api = createClient();
const form = document.querySelector("#setupForm");
const message = document.querySelector("#setupMessage");

const state = await api.auth.setupStatus();
if (state.error) {
  form.hidden = true;
  message.textContent = state.error.message;
} else if (!state.data?.needed) {
  form.hidden = true;
  message.textContent = "İlk yönetici hesabı zaten oluşturulmuş. Yeni hesapları giriş yaptıktan sonra Üyeler ve Kaptanlar sayfasından davet et.";
}

form?.addEventListener("submit", async event => {
  event.preventDefault();
  const password = form.elements.password.value;
  if (password !== form.elements.confirmPassword.value) {
    message.textContent = "Şifreler eşleşmiyor.";
    return;
  }
  const button = form.querySelector("button[type=submit]");
  button.disabled = true;
  const result = await api.auth.createFirstAdmin({
    full_name: form.elements.full_name.value.trim(),
    username: form.elements.username.value.trim(),
    email: form.elements.email.value.trim(),
    password
  });
  if (result.error) {
    message.textContent = result.error.message;
    button.disabled = false;
    return;
  }
  location.replace("index.html");
});
