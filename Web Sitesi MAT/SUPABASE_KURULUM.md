# Takım Portalı — Supabase kurulumu

Site, HTML/JS olarak Live Server üzerinden açılır. Her bilgisayarın ortak verileri Supabase Cloud'dan gelir; bilgisayarların internete bağlı olması gerekir. Site dosyalarını Supabase'e yayınlamıyoruz.

## 1. Veritabanı

İlk veritabanı sorgusu başarıyla çalıştırıldı. Departman yönetimi için ek yetkiyi de vermek üzere Supabase SQL Editor'de supabase/department-permissions.sql dosyasını açıp içeriğini çalıştırın.

## 2. Giriş ayarları

Supabase Dashboard'da Authentication bölümünü açın:
- E-posta sağlayıcısı açık olsun ve herkese açık kullanıcı kaydını kapatın.
- URL Configuration içindeki Redirect URLs listesine şu adresleri ekleyin:
  http://localhost:5500/**
  http://127.0.0.1:5500/**
- Live Server başka bir port kullanırsa, aynı adresleri o port numarasıyla da ekleyin.

## 3. İlk yönetici hesabı

Authentication > Users bölümünden kendi e-posta adresinle bir kullanıcı oluştur veya davet et. Hesap oluşturulunca SQL Editor'de aşağıdaki sorguda e-posta adresini değiştirip çalıştır. Bu işlem yalnızca bu hesabı ana kaptan yapar.

    update public.profiles
    set role = 'admin', department_id = null
    where id = (
      select id from auth.users
      where lower(email) = lower('SENIN_EPOSTA_ADRESIN')
    );

Davet bağlantısı, ayarladığın yerel portal adresindeki set-password.html sayfasına döner. Auth davet e-postası ulaşmazsa SMTP ayarı gerekir. Gizli veya zayıf bir parola kullanma; eski osman / 1976 demo girişi artık kullanılmıyor.

## 4. Üyeleri portal içinden davet etme

Üye daveti güvenli Edge Function üzerinden yapılır. İşlevin kodu supabase/functions/manage-team-member/index.ts dosyasında bulunur. Node.js 20 veya üstü olan bilgisayarda, PowerShell'i bu proje klasöründe açıp aşağıdaki komutları sırayla çalıştır:

    npx supabase@latest login
    npx supabase@latest functions deploy manage-team-member --project-ref bqeeryvvvsuvhzjkdjcq --use-api

İlk komut Supabase hesabınla tarayıcıda oturum açtırır; erişim anahtarını sohbete veya proje dosyalarına koyma. İkinci komut yalnızca üye davet işlevini projeye yükler. --use-api Docker kurmadan yüklemeyi dener.

## Güvenlik

- public/js/supabase-config.js içinde yalnızca tarayıcıda kullanılabilen publishable anahtar vardır; RLS politikaları veritabanı erişimini sınırlar.
- sb_secret anahtarını hiçbir HTML/JS dosyasına veya proje klasörüne koyma. Supabase Edge Function ayrıcalıklı işlemler için anahtarı güvenli ortamdan alır.
- Üyeler kendi görevlerinin durumunu değiştirir; yan kaptan kendi departmanında görev/duyuru/etkinlik yönetir; ana kaptan ekip yönetimini yapar.
- Bu bilgisayarda görünen değişiklikler Supabase'e kaydolduktan sonra diğer bilgisayarlarda sayfayı yenileyince görünür.