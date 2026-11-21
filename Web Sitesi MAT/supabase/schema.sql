-- Takım Portalı: ortak veritabanı ve temel erişim kuralları
-- Supabase Dashboard > SQL Editor bölümünde bu dosyanın tamamını çalıştırın.
-- Bu dosyada gizli/service-role anahtarı bulunmaz.

create table if not exists public.departments (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  created_at timestamptz not null default now()
);

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  username text unique,
  role text not null default 'pending'
    check (role in ('pending', 'admin', 'captain', 'member')),
  department_id uuid references public.departments(id) on delete restrict,
  created_at timestamptz not null default now()
);

create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  department_id uuid not null references public.departments(id) on delete restrict,
  assignee_id uuid references public.profiles(id) on delete set null,
  starts_on date not null default current_date,
  due_on date,
  status text not null default 'Bekliyor'
    check (status in ('Bekliyor', 'Devam ediyor', 'Tamamlandı')),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text not null default '',
  department_id uuid references public.departments(id) on delete restrict,
  publish_on date not null default current_date,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.events (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text not null default '',
  location text not null default '',
  starts_on date not null,
  ends_on date not null,
  starts_at time,
  department_id uuid references public.departments(id) on delete restrict,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint events_dates_valid check (ends_on >= starts_on)
);

create index if not exists profiles_department_id_idx on public.profiles(department_id);
create index if not exists tasks_department_id_idx on public.tasks(department_id);
create index if not exists tasks_assignee_id_idx on public.tasks(assignee_id);
create index if not exists tasks_due_on_idx on public.tasks(due_on);
create index if not exists announcements_department_date_idx on public.announcements(department_id, publish_on);
create index if not exists events_department_start_idx on public.events(department_id, starts_on);

-- Auth davetiyle gelen kullanıcıyı varsayılan olarak beklemede tut.
-- Yönetici ataması yapılana kadar görev/duyuru/etkinlik verilerine erişemez.
create or replace function public.create_pending_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name, username, role)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data ->> 'full_name', ''), split_part(coalesce(new.email, ''), '@', 1)),
    nullif(new.raw_user_meta_data ->> 'username', ''),
    'pending'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created_profile on auth.users;
create trigger on_auth_user_created_profile
  after insert on auth.users
  for each row execute function public.create_pending_profile();

-- RLS politikalarında güvenli biçimde kullanılacak, oturum açan kişinin rol/departman bilgileri.
create or replace function public.current_team_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select p.role
  from public.profiles as p
  where p.id = auth.uid()
$$;

create or replace function public.current_team_department()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.department_id
  from public.profiles as p
  where p.id = auth.uid()
$$;

revoke all on function public.create_pending_profile() from public, anon, authenticated;
revoke all on function public.current_team_role() from public, anon;
revoke all on function public.current_team_department() from public, anon;
grant execute on function public.current_team_role() to authenticated;
grant execute on function public.current_team_department() to authenticated;

alter table public.departments enable row level security;
alter table public.profiles enable row level security;
alter table public.tasks enable row level security;
alter table public.announcements enable row level security;
alter table public.events enable row level security;

drop policy if exists departments_read_team on public.departments;
create policy departments_read_team on public.departments
  for select to authenticated
  using (public.current_team_role() in ('admin', 'captain', 'member'));

drop policy if exists departments_admin_manage on public.departments;
create policy departments_admin_manage on public.departments
  for all to authenticated
  using (public.current_team_role() = 'admin')
  with check (public.current_team_role() = 'admin');

drop policy if exists profiles_read_team on public.profiles;
create policy profiles_read_team on public.profiles
  for select to authenticated
  using (
    id = auth.uid()
    or public.current_team_role() = 'admin'
    or (
      public.current_team_role() in ('captain', 'member')
      and department_id = public.current_team_department()
    )
  );

drop policy if exists tasks_read_scope on public.tasks;
create policy tasks_read_scope on public.tasks
  for select to authenticated
  using (
    public.current_team_role() = 'admin'
    or (
      public.current_team_role() in ('captain', 'member')
      and department_id = public.current_team_department()
    )
  );

drop policy if exists tasks_create_scope on public.tasks;
create policy tasks_create_scope on public.tasks
  for insert to authenticated
  with check (
    (
      public.current_team_role() = 'admin'
      and (created_by is null or created_by = auth.uid())
    )
    or (
      public.current_team_role() = 'captain'
      and department_id = public.current_team_department()
      and created_by = auth.uid()
      and (
        assignee_id is null
        or exists (
          select 1
          from public.profiles as assignee
          where assignee.id = tasks.assignee_id
            and assignee.department_id = public.current_team_department()
            and assignee.role in ('captain', 'member')
        )
      )
    )
  );

drop policy if exists tasks_update_scope on public.tasks;
create policy tasks_update_scope on public.tasks
  for update to authenticated
  using (
    public.current_team_role() = 'admin'
    or (
      public.current_team_role() = 'member'
      and assignee_id = auth.uid()
    )
  )
  with check (
    public.current_team_role() = 'admin'
    or (
      public.current_team_role() = 'member'
      and assignee_id = auth.uid()
    )
  );

drop policy if exists tasks_delete_admin on public.tasks;
create policy tasks_delete_admin on public.tasks
  for delete to authenticated
  using (public.current_team_role() = 'admin');

-- Üyeler yalnızca kendilerine atanmış görevin durumunu değiştirebilir.
create or replace function public.protect_member_task_fields()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if public.current_team_role() = 'member' and (
    new.id is distinct from old.id
    or new.title is distinct from old.title
    or new.department_id is distinct from old.department_id
    or new.assignee_id is distinct from old.assignee_id
    or new.starts_on is distinct from old.starts_on
    or new.due_on is distinct from old.due_on
    or new.created_by is distinct from old.created_by
    or new.created_at is distinct from old.created_at
  ) then
    raise exception 'Üyeler yalnızca kendi görevlerinin durumunu değiştirebilir.';
  end if;
  return new;
end;
$$;

revoke all on function public.protect_member_task_fields() from public, anon, authenticated;
drop trigger if exists protect_member_task_fields_trigger on public.tasks;
create trigger protect_member_task_fields_trigger
  before update on public.tasks
  for each row execute function public.protect_member_task_fields();

drop policy if exists announcements_read_scope on public.announcements;
create policy announcements_read_scope on public.announcements
  for select to authenticated
  using (
    public.current_team_role() = 'admin'
    or (
      public.current_team_role() in ('captain', 'member')
      and (department_id is null or department_id = public.current_team_department())
    )
  );

drop policy if exists announcements_create_scope on public.announcements;
create policy announcements_create_scope on public.announcements
  for insert to authenticated
  with check (
    (public.current_team_role() = 'admin' and (created_by is null or created_by = auth.uid()))
    or (
      public.current_team_role() = 'captain'
      and department_id = public.current_team_department()
      and created_by = auth.uid()
    )
  );

drop policy if exists announcements_update_scope on public.announcements;
create policy announcements_update_scope on public.announcements
  for update to authenticated
  using (
    public.current_team_role() = 'admin'
    or (public.current_team_role() = 'captain' and department_id = public.current_team_department())
  )
  with check (
    public.current_team_role() = 'admin'
    or (public.current_team_role() = 'captain' and department_id = public.current_team_department())
  );

drop policy if exists announcements_delete_scope on public.announcements;
create policy announcements_delete_scope on public.announcements
  for delete to authenticated
  using (
    public.current_team_role() = 'admin'
    or (public.current_team_role() = 'captain' and department_id = public.current_team_department())
  );

drop policy if exists events_read_scope on public.events;
create policy events_read_scope on public.events
  for select to authenticated
  using (
    public.current_team_role() = 'admin'
    or (
      public.current_team_role() in ('captain', 'member')
      and (department_id is null or department_id = public.current_team_department())
    )
  );

drop policy if exists events_create_scope on public.events;
create policy events_create_scope on public.events
  for insert to authenticated
  with check (
    (public.current_team_role() = 'admin' and (created_by is null or created_by = auth.uid()))
    or (
      public.current_team_role() = 'captain'
      and department_id = public.current_team_department()
      and created_by = auth.uid()
    )
  );

drop policy if exists events_update_scope on public.events;
create policy events_update_scope on public.events
  for update to authenticated
  using (
    public.current_team_role() = 'admin'
    or (public.current_team_role() = 'captain' and department_id = public.current_team_department())
  )
  with check (
    public.current_team_role() = 'admin'
    or (public.current_team_role() = 'captain' and department_id = public.current_team_department())
  );

drop policy if exists events_delete_scope on public.events;
create policy events_delete_scope on public.events
  for delete to authenticated
  using (
    public.current_team_role() = 'admin'
    or (public.current_team_role() = 'captain' and department_id = public.current_team_department())
  );

-- Bu ekipte kullanılacak başlangıç departmanları.
insert into public.departments (name)
values ('Yazılım'), ('Mekanik'), ('PR')
on conflict (name) do nothing;

-- İstemci yetkileri: RLS kuralları aşağıdaki erişimleri satır bazında sınırlar.
revoke all on public.departments, public.profiles, public.tasks, public.announcements, public.events from anon;
grant select, insert, update, delete on public.departments to authenticated;
grant select (id, full_name, username, role, department_id, created_at) on public.profiles to authenticated;
grant select, insert, update, delete on public.tasks, public.announcements, public.events to authenticated;