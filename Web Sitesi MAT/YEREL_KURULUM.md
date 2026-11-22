# Takım Portalı — Yerel deneme kurulumu

Bu sürümde arayüz, API ve SQLite veritabanı tek bir bilgisayarda çalışır. Diğer bilgisayarlar aynı yerel ağdaysa tarayıcılarıyla bu bilgisayardaki adrese bağlanır.

## Sunucu bilgisayarında ilk açılış

1. Sunucu olarak kullanılacak bilgisayarda bu klasörü aç.
2. `BASLAT.bat` dosyasına çift tıkla. Alternatif olarak VS Code Terminal’de `node --disable-warning=ExperimentalWarning server.js` yaz.
3. Sunucu bilgisayarında `http://localhost:3000` adresine gir.
4. Giriş sayfasındaki **Yönetici hesabını oluştur** bağlantısından ilk hesabı kur. Bu işlem yalnızca sunucu bilgisayarının kendisinden yapılabilir.
5. Sunucuyu açık bırak. Kapatmak için açılan pencerede `Ctrl+C` kullan.

Bu sürüm Node.js’in `node:sqlite` özelliğini kullanır; ayrıca `npm install` gerekmez. Sunucu bilgisayarında Node.js 24 veya daha yenisi kurulu olmalı.

## Aynı ağdaki diğer bilgisayarlar

1. Sunucu penceresinde **Aynı ağdaki cihazlar için** satırında yazan adresi bul. Örneğin `http://192.168.1.25:3000`.
2. Diğer bilgisayarlarda tarayıcıyla bu adresi aç. Diğer kişiler bu klasörün kendi kopyasını açmayacak; aynı sunucu adresini kullanacak.
3. Windows Güvenlik Duvarı sorarsa yalnızca **özel ağlarda** erişime izin ver.

Bu deneme aynı Wi‑Fi/kablolu ağ içindir. Modemden port yönlendirmesi yapıp siteyi internete açmayın. Sunucu bilgisayarı kapanırsa diğer kişiler de portala erişemez.

## Üye daveti

Yönetici olarak portala **sunucu bilgisayarının IPv4 adresiyle** gir. Üyeler sayfasında davet oluşturup bağlantıyı kendin kopyalayarak üyeye gönder. E-posta gönderilmez; davet bağlantısı 24 saat geçerlidir. Üye bağlantıyı aynı ağdayken açıp kendi şifresini belirler.

## Veritabanı ve eski kayıtlar

Veritabanı dosyası sunucu bilgisayarında `%LOCALAPPDATA%\TakimYonetimPortali\portal.sqlite` konumunda tutulur; OneDrive proje klasörüne konmaz. Sunucuyu durdurup bu dosyanın kopyasını alarak yedekleyebilirsin.

İlk çalıştırmada Yazılım, Mekanik ve PR departmanları eklenir. **Önceki sistemdeki kullanıcılar, görevler, duyurular ve etkinlikler otomatik taşınmadı.** İlk yönetici hesabını bu yerel veritabanında yeniden oluştur.

Bu yerel HTTP sürümünü yalnızca kapalı deneme ağı içinde kullanın; internet üzerinden gerçek kullanım için güvenli bir sunucu ve HTTPS gerekir.
