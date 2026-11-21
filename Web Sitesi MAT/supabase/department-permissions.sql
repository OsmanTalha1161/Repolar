-- Departman ekleme, ad değiştirme ve silme yetkisi.
-- RLS yalnızca admin rolüne bu işlemleri açar.
grant insert, update, delete on public.departments to authenticated;