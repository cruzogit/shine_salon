-- Salon billing: Supabase schema + row level security.
-- Run once in: Supabase dashboard -> SQL Editor -> New query -> paste -> Run.
--
-- Every collection is a table with the same shape: a text id, a jsonb "data" document and a timestamp.
-- (The app was built around document-style records, so this keeps the data model unchanged.)
-- The admin is the auth user admin@salon.app.

create table if not exists public.staff    (id text primary key default gen_random_uuid()::text, data jsonb not null default '{}'::jsonb, created_at timestamptz not null default now());
create table if not exists public.roles    (like public.staff including all);
create table if not exists public.clients  (like public.staff including all);
create table if not exists public.bills    (like public.staff including all);
create table if not exists public.services (like public.staff including all);
create table if not exists public.offers   (like public.staff including all);
create table if not exists public.expenses (like public.staff including all);

-- Helpful indexes for the lookups the app performs
create index if not exists staff_username_idx   on public.staff   ((data->>'username'));
create index if not exists clients_mobile_idx   on public.clients ((data->>'mobile'));
create index if not exists clients_userid_idx   on public.clients ((data->>'userId'));
create index if not exists services_userid_idx  on public.services((data->>'userId'));
create index if not exists offers_userid_idx    on public.offers  ((data->>'userId'));
create index if not exists expenses_userid_idx  on public.expenses((data->>'userId'));
create index if not exists bills_date_idx       on public.bills   ((data->>'date'));

create or replace function public.is_salon_admin() returns boolean
language sql stable set search_path = '' as $$
  select coalesce(auth.jwt() ->> 'email', '') = 'admin@salon.app'
$$;

alter table public.staff    enable row level security;
alter table public.roles    enable row level security;
alter table public.clients  enable row level security;
alter table public.bills    enable row level security;
alter table public.services enable row level security;
alter table public.offers   enable row level security;
alter table public.expenses enable row level security;

-- Table privileges for signed-in users (row level security below still decides which rows)
grant usage on schema public to authenticated;
grant select, insert, update, delete on public.staff, public.roles, public.clients, public.bills, public.services, public.offers, public.expenses to authenticated;

-- Staff + roles: any signed-in user can read, only the admin can change
create policy "staff read"  on public.staff for select to authenticated using (true);
create policy "staff write" on public.staff for all    to authenticated using (public.is_salon_admin()) with check (public.is_salon_admin());
create policy "roles read"  on public.roles for select to authenticated using (true);
create policy "roles write" on public.roles for all    to authenticated using (public.is_salon_admin()) with check (public.is_salon_admin());

-- Day-to-day data: signed-in users can read/create/edit, only the admin can delete
create policy "bills select"    on public.bills    for select to authenticated using (true);
create policy "bills insert"    on public.bills    for insert to authenticated with check (true);
create policy "bills update"    on public.bills    for update to authenticated using (true) with check (true);
create policy "bills delete"    on public.bills    for delete to authenticated using (public.is_salon_admin());

create policy "clients select"  on public.clients  for select to authenticated using (true);
create policy "clients insert"  on public.clients  for insert to authenticated with check (true);
create policy "clients update"  on public.clients  for update to authenticated using (true) with check (true);
create policy "clients delete"  on public.clients  for delete to authenticated using (public.is_salon_admin());

create policy "services select" on public.services for select to authenticated using (true);
create policy "services insert" on public.services for insert to authenticated with check (true);
create policy "services update" on public.services for update to authenticated using (true) with check (true);
create policy "services delete" on public.services for delete to authenticated using (public.is_salon_admin());

create policy "offers select"   on public.offers   for select to authenticated using (true);
create policy "offers insert"   on public.offers   for insert to authenticated with check (true);
create policy "offers update"   on public.offers   for update to authenticated using (true) with check (true);
create policy "offers delete"   on public.offers   for delete to authenticated using (public.is_salon_admin());

create policy "expenses select" on public.expenses for select to authenticated using (true);
create policy "expenses insert" on public.expenses for insert to authenticated with check (true);
create policy "expenses update" on public.expenses for update to authenticated using (true) with check (true);
create policy "expenses delete" on public.expenses for delete to authenticated using (public.is_salon_admin());


-- Products (retail items that can be added to bills, managed on the Products page)
create table if not exists public.products (like public.staff including all);
create index if not exists products_userid_idx on public.products ((data->>'userId'));
alter table public.products enable row level security;
grant select, insert, update, delete on public.products to authenticated;
create policy "products select" on public.products for select to authenticated using (true);
create policy "products insert" on public.products for insert to authenticated with check (true);
create policy "products update" on public.products for update to authenticated using (true) with check (true);
create policy "products delete" on public.products for delete to authenticated using (public.is_salon_admin());


-- Tracks which customers were sent the monthly WhatsApp message (id = "<YYYY-MM>_<mobile>")
create table if not exists public.monthly_messages (like public.staff including all);
create index if not exists monthly_messages_month_idx on public.monthly_messages ((data->>'month'));
alter table public.monthly_messages enable row level security;
grant select, insert, update, delete on public.monthly_messages to authenticated;
create policy "monthly_messages select" on public.monthly_messages for select to authenticated using (true);
create policy "monthly_messages insert" on public.monthly_messages for insert to authenticated with check (true);
create policy "monthly_messages update" on public.monthly_messages for update to authenticated using (true) with check (true);
create policy "monthly_messages delete" on public.monthly_messages for delete to authenticated using (public.is_salon_admin());


-- Reusable WhatsApp message templates for the Monthly Message page
create table if not exists public.message_templates (like public.staff including all);
alter table public.message_templates enable row level security;
grant select, insert, update, delete on public.message_templates to authenticated;
create policy "message_templates all" on public.message_templates for all to authenticated using (true) with check (true);


-- Unique bill numbers: every bill gets billNo from this counter (shown as INV-00001)
create sequence if not exists public.bill_no_seq;
create or replace function public.next_bill_no() returns integer
language sql security definer set search_path = '' as $$
  select nextval('public.bill_no_seq')::int
$$;
revoke all on function public.next_bill_no() from public, anon;
grant execute on function public.next_bill_no() to authenticated;
create unique index if not exists bills_bill_no_unique on public.bills (((data->>'billNo')::int)) where data ? 'billNo';
