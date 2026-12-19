create type public.app_role as enum ('admin', 'pharmacist', 'salesman');

-- ============ staff ============
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  email text not null default '',
  created_at timestamptz not null default now()
);
create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  role public.app_role not null,
  created_at timestamptz not null default now()
);

create or replace function public.has_role(_user_id uuid, _role public.app_role)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles where user_id = _user_id and role = _role)
$$;
create or replace function public.is_staff()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles where user_id = auth.uid())
$$;
create or replace function public.can_manage()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles where user_id = auth.uid() and role in ('admin', 'pharmacist'))
$$;
create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles where user_id = auth.uid() and role = 'admin')
$$;

grant select on public.profiles to authenticated;
grant update (full_name) on public.profiles to authenticated;
grant all on public.profiles to service_role;
alter table public.profiles enable row level security;
create policy "Read own profile or admin reads all" on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select public.is_admin()));
create policy "Update own profile" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

grant select, insert, update, delete on public.user_roles to authenticated;
grant all on public.user_roles to service_role;
alter table public.user_roles enable row level security;
create policy "Read own role or admin reads all" on public.user_roles for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));
create policy "Admin adds roles" on public.user_roles for insert to authenticated
  with check ((select public.is_admin()));
create policy "Admin changes roles" on public.user_roles for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "Admin removes roles" on public.user_roles for delete to authenticated
  using ((select public.is_admin()));

-- ============ activity log ============
create table public.activity_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid,
  user_name text not null default '',
  action text not null,
  details text not null default '',
  created_at timestamptz not null default now()
);
create index activity_logs_created_at_idx on public.activity_logs (created_at desc);
grant select on public.activity_logs to authenticated;
grant all on public.activity_logs to service_role;
alter table public.activity_logs enable row level security;
create policy "Admin reads activity" on public.activity_logs for select to authenticated
  using ((select public.is_admin()));

create or replace function public._log(_action text, _details text)
returns void language plpgsql security definer set search_path = public as $$
declare v_name text;
begin
  select coalesce(nullif(full_name, ''), email) into v_name from public.profiles where id = auth.uid();
  insert into public.activity_logs (user_id, user_name, action, details)
  values (auth.uid(), coalesce(v_name, 'System'), _action, coalesce(_details, ''));
end $$;
revoke execute on function public._log(text, text) from public, anon, authenticated;

create or replace function public.log_row_change()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_row jsonb; v_verb text;
begin
  v_row := to_jsonb(case when TG_OP = 'DELETE' then old else new end);
  v_verb := case TG_OP when 'INSERT' then 'Added' when 'UPDATE' then 'Updated' else 'Deleted' end;
  perform public._log(v_verb || ' ' || TG_ARGV[0], coalesce(v_row->>'name', v_row->>'role', ''));
  return null;
end $$;
revoke execute on function public.log_row_change() from public, anon, authenticated;

-- signup: profile + first user becomes admin
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name, email)
  values (new.id,
          coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name', ''),
          coalesce(new.email, ''))
  on conflict (id) do nothing;
  perform pg_advisory_xact_lock(748291);
  if not exists (select 1 from public.user_roles) then
    insert into public.user_roles (user_id, role) values (new.id, 'admin');
  end if;
  return new;
end $$;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.protect_last_admin()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.role = 'admin' and (TG_OP = 'DELETE' or new.role <> 'admin' or new.user_id <> old.user_id) then
    if (select count(*) from public.user_roles where role = 'admin' and id <> old.id) = 0 then
      raise exception 'There must always be at least one Admin';
    end if;
  end if;
  if TG_OP = 'DELETE' then return old; end if;
  return new;
end $$;
revoke execute on function public.protect_last_admin() from public, anon, authenticated;
create trigger user_roles_protect_last_admin before update or delete on public.user_roles
  for each row execute function public.protect_last_admin();
create trigger user_roles_log after insert or update or delete on public.user_roles
  for each row execute function public.log_row_change('staff role');

-- ============ catalogue ============
create table public.categories (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  created_at timestamptz not null default now()
);
create table public.medicines (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  generic_name text not null default '',
  brand text not null default '',
  category_id uuid references public.categories(id) on delete set null,
  barcode text unique,
  purchase_price numeric(12,2) not null default 0 check (purchase_price >= 0),
  selling_price numeric(12,2) not null default 0 check (selling_price >= 0),
  description text not null default '',
  reorder_level integer not null default 20 check (reorder_level >= 0),
  created_at timestamptz not null default now()
);
create index medicines_category_id_idx on public.medicines (category_id);
create index medicines_name_idx on public.medicines (name);

create table public.batches (
  id uuid primary key default gen_random_uuid(),
  medicine_id uuid not null references public.medicines(id) on delete restrict,
  batch_number text not null,
  expiry_date date not null,
  quantity integer not null check (quantity >= 0),
  unit_cost numeric(12,2) not null default 0 check (unit_cost >= 0),
  purchase_item_id uuid,
  created_at timestamptz not null default now()
);
create index batches_medicine_id_idx on public.batches (medicine_id, expiry_date);
create index batches_expiry_idx on public.batches (expiry_date);
create index batches_purchase_item_idx on public.batches (purchase_item_id);

create table public.stock_movements (
  id uuid primary key default gen_random_uuid(),
  medicine_id uuid not null references public.medicines(id) on delete restrict,
  batch_id uuid references public.batches(id) on delete set null,
  type text not null,
  quantity integer not null,
  reason text not null default '',
  created_by uuid,
  created_by_name text not null default '',
  created_at timestamptz not null default now()
);
create index stock_movements_medicine_idx on public.stock_movements (medicine_id);
create index stock_movements_batch_idx on public.stock_movements (batch_id);
create index stock_movements_created_idx on public.stock_movements (created_at desc);

-- ============ suppliers & purchases ============
create table public.suppliers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  contact_person text not null default '',
  phone text not null default '',
  email text not null default '',
  address text not null default '',
  created_at timestamptz not null default now()
);
create table public.purchases (
  id uuid primary key default gen_random_uuid(),
  invoice_no bigint generated always as identity (start with 1001),
  supplier_id uuid not null references public.suppliers(id) on delete restrict,
  status text not null default 'ordered' check (status in ('ordered', 'received')),
  total numeric(12,2) not null default 0,
  returned_total numeric(12,2) not null default 0,
  notes text not null default '',
  created_by uuid,
  created_by_name text not null default '',
  created_at timestamptz not null default now(),
  received_at timestamptz
);
create index purchases_supplier_idx on public.purchases (supplier_id, created_at desc);
create index purchases_created_idx on public.purchases (created_at desc);
create table public.purchase_items (
  id uuid primary key default gen_random_uuid(),
  purchase_id uuid not null references public.purchases(id) on delete cascade,
  medicine_id uuid not null references public.medicines(id) on delete restrict,
  batch_number text not null,
  expiry_date date not null,
  quantity integer not null check (quantity > 0),
  unit_cost numeric(12,2) not null check (unit_cost >= 0),
  returned_qty integer not null default 0 check (returned_qty >= 0)
);
create index purchase_items_purchase_idx on public.purchase_items (purchase_id);
create index purchase_items_medicine_idx on public.purchase_items (medicine_id);
create table public.supplier_payments (
  id uuid primary key default gen_random_uuid(),
  supplier_id uuid not null references public.suppliers(id) on delete restrict,
  purchase_id uuid references public.purchases(id) on delete set null,
  amount numeric(12,2) not null check (amount > 0),
  note text not null default '',
  created_by uuid,
  created_at timestamptz not null default now()
);
create index supplier_payments_supplier_idx on public.supplier_payments (supplier_id, created_at desc);
create index supplier_payments_purchase_idx on public.supplier_payments (purchase_id);

-- ============ customers & sales ============
create table public.customers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  phone text not null default '',
  email text not null default '',
  address text not null default '',
  created_at timestamptz not null default now()
);
create table public.sales (
  id uuid primary key default gen_random_uuid(),
  invoice_no bigint generated always as identity (start with 1001),
  customer_id uuid references public.customers(id) on delete restrict,
  subtotal numeric(12,2) not null default 0,
  discount numeric(12,2) not null default 0,
  total numeric(12,2) not null default 0,
  paid numeric(12,2) not null default 0,
  created_by uuid,
  created_by_name text not null default '',
  created_at timestamptz not null default now()
);
create index sales_customer_idx on public.sales (customer_id, created_at desc);
create index sales_created_idx on public.sales (created_at desc);
create table public.sale_items (
  id uuid primary key default gen_random_uuid(),
  sale_id uuid not null references public.sales(id) on delete cascade,
  medicine_id uuid not null references public.medicines(id) on delete restrict,
  batch_id uuid references public.batches(id) on delete set null,
  quantity integer not null check (quantity > 0),
  unit_price numeric(12,2) not null,
  unit_cost numeric(12,2) not null default 0,
  discount numeric(12,2) not null default 0
);
create index sale_items_sale_idx on public.sale_items (sale_id);
create index sale_items_medicine_idx on public.sale_items (medicine_id);
create index sale_items_batch_idx on public.sale_items (batch_id);
create table public.customer_payments (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers(id) on delete restrict,
  sale_id uuid references public.sales(id) on delete set null,
  amount numeric(12,2) not null check (amount > 0),
  note text not null default '',
  created_by uuid,
  created_at timestamptz not null default now()
);
create index customer_payments_customer_idx on public.customer_payments (customer_id, created_at desc);
create index customer_payments_sale_idx on public.customer_payments (sale_id);

-- ============ grants + RLS ============
grant select, insert, update, delete on public.categories, public.medicines, public.suppliers, public.customers to authenticated;
grant select on public.batches, public.stock_movements, public.purchases, public.purchase_items, public.sales, public.sale_items to authenticated;
grant select, insert on public.supplier_payments, public.customer_payments to authenticated;
grant all on public.categories, public.medicines, public.batches, public.stock_movements, public.suppliers, public.purchases,
  public.purchase_items, public.supplier_payments, public.customers, public.sales, public.sale_items, public.customer_payments to service_role;

alter table public.categories enable row level security;
alter table public.medicines enable row level security;
alter table public.batches enable row level security;
alter table public.stock_movements enable row level security;
alter table public.suppliers enable row level security;
alter table public.purchases enable row level security;
alter table public.purchase_items enable row level security;
alter table public.supplier_payments enable row level security;
alter table public.customers enable row level security;
alter table public.sales enable row level security;
alter table public.sale_items enable row level security;
alter table public.customer_payments enable row level security;

create policy "Staff read categories" on public.categories for select to authenticated using ((select public.is_staff()));
create policy "Managers add categories" on public.categories for insert to authenticated with check ((select public.can_manage()));
create policy "Managers edit categories" on public.categories for update to authenticated using ((select public.can_manage())) with check ((select public.can_manage()));
create policy "Managers delete categories" on public.categories for delete to authenticated using ((select public.can_manage()));

create policy "Staff read medicines" on public.medicines for select to authenticated using ((select public.is_staff()));
create policy "Managers add medicines" on public.medicines for insert to authenticated with check ((select public.can_manage()));
create policy "Managers edit medicines" on public.medicines for update to authenticated using ((select public.can_manage())) with check ((select public.can_manage()));
create policy "Managers delete medicines" on public.medicines for delete to authenticated using ((select public.can_manage()));

create policy "Staff read batches" on public.batches for select to authenticated using ((select public.is_staff()));
create policy "Staff read stock movements" on public.stock_movements for select to authenticated using ((select public.is_staff()));

create policy "Managers read suppliers" on public.suppliers for select to authenticated using ((select public.can_manage()));
create policy "Managers add suppliers" on public.suppliers for insert to authenticated with check ((select public.can_manage()));
create policy "Managers edit suppliers" on public.suppliers for update to authenticated using ((select public.can_manage())) with check ((select public.can_manage()));
create policy "Managers delete suppliers" on public.suppliers for delete to authenticated using ((select public.can_manage()));

create policy "Managers read purchases" on public.purchases for select to authenticated using ((select public.can_manage()));
create policy "Managers read purchase items" on public.purchase_items for select to authenticated using ((select public.can_manage()));
create policy "Managers read supplier payments" on public.supplier_payments for select to authenticated using ((select public.can_manage()));
create policy "Managers add supplier payments" on public.supplier_payments for insert to authenticated
  with check ((select public.can_manage()) and created_by = (select auth.uid()) and purchase_id is null);

create policy "Staff read customers" on public.customers for select to authenticated using ((select public.is_staff()));
create policy "Staff add customers" on public.customers for insert to authenticated with check ((select public.is_staff()));
create policy "Staff edit customers" on public.customers for update to authenticated using ((select public.is_staff())) with check ((select public.is_staff()));
create policy "Managers delete customers" on public.customers for delete to authenticated using ((select public.can_manage()));

create policy "Staff read sales" on public.sales for select to authenticated using ((select public.is_staff()));
create policy "Staff read sale items" on public.sale_items for select to authenticated using ((select public.is_staff()));
create policy "Staff read customer payments" on public.customer_payments for select to authenticated using ((select public.is_staff()));
create policy "Staff add customer payments" on public.customer_payments for insert to authenticated
  with check ((select public.is_staff()) and created_by = (select auth.uid()) and sale_id is null);

create trigger categories_log after insert or update or delete on public.categories for each row execute function public.log_row_change('category');
create trigger medicines_log after insert or update or delete on public.medicines for each row execute function public.log_row_change('medicine');
create trigger suppliers_log after insert or update or delete on public.suppliers for each row execute function public.log_row_change('supplier');
create trigger customers_log after insert or update or delete on public.customers for each row execute function public.log_row_change('customer');

create or replace function public.log_payment()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public._log(TG_ARGV[0], new.amount::text);
  return null;
end $$;
revoke execute on function public.log_payment() from public, anon, authenticated;
create trigger supplier_payments_log after insert on public.supplier_payments for each row execute function public.log_payment('Paid supplier');
create trigger customer_payments_log after insert on public.customer_payments for each row execute function public.log_payment('Received customer payment');

-- ============ views ============
create view public.medicine_stock with (security_invoker = true) as
select m.id, m.name, m.generic_name, m.brand, m.category_id, c.name as category_name, m.barcode,
       m.purchase_price, m.selling_price, m.description, m.reorder_level, m.created_at,
       coalesce(s.stock, 0)::int as stock,
       coalesce(s.expired_qty, 0)::int as expired_qty,
       s.nearest_expiry,
       coalesce(s.stock_value, 0)::numeric(14,2) as stock_value,
       (coalesce(s.stock, 0) <= m.reorder_level) as is_low
from public.medicines m
left join public.categories c on c.id = m.category_id
left join lateral (
  select sum(b.quantity) filter (where b.expiry_date >= current_date) as stock,
         sum(b.quantity) filter (where b.expiry_date < current_date) as expired_qty,
         min(b.expiry_date) filter (where b.quantity > 0 and b.expiry_date >= current_date) as nearest_expiry,
         sum(b.quantity * b.unit_cost) filter (where b.expiry_date >= current_date) as stock_value
  from public.batches b where b.medicine_id = m.id
) s on true;

create view public.supplier_balances with (security_invoker = true) as
select s.id, s.name, s.contact_person, s.phone, s.email, s.address, s.created_at,
       coalesce(p.purchased, 0)::numeric(14,2) as total_purchased,
       coalesce(pay.paid, 0)::numeric(14,2) as total_paid,
       (coalesce(p.purchased, 0) - coalesce(pay.paid, 0))::numeric(14,2) as due
from public.suppliers s
left join lateral (select sum(total - returned_total) as purchased from public.purchases where supplier_id = s.id and status = 'received') p on true
left join lateral (select sum(amount) as paid from public.supplier_payments where supplier_id = s.id) pay on true;

create view public.customer_balances with (security_invoker = true) as
select c.id, c.name, c.phone, c.email, c.address, c.created_at,
       coalesce(s.bought, 0)::numeric(14,2) as total_purchased,
       coalesce(pay.paid, 0)::numeric(14,2) as total_paid,
       (coalesce(s.bought, 0) - coalesce(pay.paid, 0))::numeric(14,2) as due
from public.customers c
left join lateral (select sum(total) as bought from public.sales where customer_id = c.id) s on true
left join lateral (select sum(amount) as paid from public.customer_payments where customer_id = c.id) pay on true;

grant select on public.medicine_stock, public.supplier_balances, public.customer_balances to authenticated;
grant select on public.medicine_stock, public.supplier_balances, public.customer_balances to service_role;

-- ============ actions ============
create or replace function public._user_name()
returns text language sql stable security definer set search_path = public as $$
  select coalesce((select coalesce(nullif(full_name, ''), email) from public.profiles where id = auth.uid()), '')
$$;
revoke execute on function public._user_name() from public, anon, authenticated;

create or replace function public.create_sale(_customer_id uuid, _items jsonb, _discount numeric, _paid numeric)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_sale uuid; v_item jsonb; v_med public.medicines; v_batch public.batches;
  v_need int; v_qty int; v_take int; v_disc numeric; v_first boolean;
  v_sub numeric := 0; v_total numeric; v_paid numeric; v_inv bigint; v_name text := public._user_name();
begin
  if not public.is_staff() then raise exception 'You do not have access to make sales'; end if;
  if _items is null or jsonb_typeof(_items) <> 'array' or jsonb_array_length(_items) = 0 then
    raise exception 'The cart is empty';
  end if;
  insert into public.sales (customer_id, created_by, created_by_name)
  values (_customer_id, auth.uid(), v_name) returning id, invoice_no into v_sale, v_inv;

  for v_item in select * from jsonb_array_elements(_items) loop
    v_qty := (v_item->>'quantity')::int;
    v_disc := round(coalesce((v_item->>'discount')::numeric, 0), 2);
    if v_qty is null or v_qty <= 0 then raise exception 'Quantity must be at least 1'; end if;
    select * into v_med from public.medicines where id = (v_item->>'medicine_id')::uuid;
    if not found then raise exception 'Medicine not found'; end if;
    if v_disc < 0 or v_disc > v_med.selling_price * v_qty then
      raise exception 'Discount for % is not valid', v_med.name;
    end if;
    v_need := v_qty; v_first := true;
    for v_batch in
      select * from public.batches
      where medicine_id = v_med.id and quantity > 0 and expiry_date >= current_date
      order by expiry_date, created_at for update
    loop
      exit when v_need = 0;
      v_take := least(v_need, v_batch.quantity);
      update public.batches set quantity = quantity - v_take where id = v_batch.id;
      insert into public.sale_items (sale_id, medicine_id, batch_id, quantity, unit_price, unit_cost, discount)
      values (v_sale, v_med.id, v_batch.id, v_take, v_med.selling_price, v_batch.unit_cost, case when v_first then v_disc else 0 end);
      insert into public.stock_movements (medicine_id, batch_id, type, quantity, reason, created_by, created_by_name)
      values (v_med.id, v_batch.id, 'sale', -v_take, 'Invoice #' || v_inv, auth.uid(), v_name);
      v_need := v_need - v_take; v_first := false;
    end loop;
    if v_need > 0 then raise exception 'Not enough stock for %', v_med.name; end if;
    v_sub := v_sub + v_med.selling_price * v_qty - v_disc;
  end loop;

  _discount := round(coalesce(_discount, 0), 2);
  if _discount < 0 or _discount > v_sub then raise exception 'Discount is not valid'; end if;
  v_total := v_sub - _discount;
  if _customer_id is null then
    v_paid := v_total;
  else
    v_paid := least(greatest(round(coalesce(_paid, 0), 2), 0), v_total);
  end if;
  update public.sales set subtotal = v_sub, discount = _discount, total = v_total, paid = v_paid where id = v_sale;
  if _customer_id is not null and v_paid > 0 then
    insert into public.customer_payments (customer_id, sale_id, amount, note, created_by)
    values (_customer_id, v_sale, v_paid, 'Paid at sale', auth.uid());
  end if;
  perform public._log('Made a sale', 'Invoice #' || v_inv || ', total ' || v_total);
  return v_sale;
end $$;

create or replace function public.receive_purchase(_purchase_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_p public.purchases; v_it public.purchase_items; v_batch uuid; v_name text := public._user_name();
begin
  if not public.can_manage() then raise exception 'You do not have access to receive purchases'; end if;
  select * into v_p from public.purchases where id = _purchase_id for update;
  if not found then raise exception 'Purchase not found'; end if;
  if v_p.status <> 'ordered' then raise exception 'This purchase was already received'; end if;
  for v_it in select * from public.purchase_items where purchase_id = _purchase_id loop
    insert into public.batches (medicine_id, batch_number, expiry_date, quantity, unit_cost, purchase_item_id)
    values (v_it.medicine_id, v_it.batch_number, v_it.expiry_date, v_it.quantity, v_it.unit_cost, v_it.id)
    returning id into v_batch;
    insert into public.stock_movements (medicine_id, batch_id, type, quantity, reason, created_by, created_by_name)
    values (v_it.medicine_id, v_batch, 'purchase', v_it.quantity, 'Purchase #' || v_p.invoice_no, auth.uid(), v_name);
    update public.medicines set purchase_price = v_it.unit_cost where id = v_it.medicine_id;
  end loop;
  update public.purchases set status = 'received', received_at = now() where id = _purchase_id;
  perform public._log('Received purchase', 'Purchase #' || v_p.invoice_no);
end $$;

create or replace function public.create_purchase(_supplier_id uuid, _items jsonb, _paid numeric, _receive boolean, _notes text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_inv bigint; v_item jsonb; v_total numeric := 0; v_qty int; v_cost numeric; v_paid numeric;
begin
  if not public.can_manage() then raise exception 'You do not have access to create purchases'; end if;
  if _items is null or jsonb_typeof(_items) <> 'array' or jsonb_array_length(_items) = 0 then
    raise exception 'Add at least one item';
  end if;
  insert into public.purchases (supplier_id, notes, created_by, created_by_name)
  values (_supplier_id, coalesce(_notes, ''), auth.uid(), public._user_name()) returning id, invoice_no into v_id, v_inv;
  for v_item in select * from jsonb_array_elements(_items) loop
    v_qty := (v_item->>'quantity')::int; v_cost := round((v_item->>'unit_cost')::numeric, 2);
    if v_qty is null or v_qty <= 0 then raise exception 'Quantity must be at least 1'; end if;
    if v_cost is null or v_cost < 0 then raise exception 'Cost is not valid'; end if;
    if coalesce(trim(v_item->>'batch_number'), '') = '' then raise exception 'Batch number is required'; end if;
    insert into public.purchase_items (purchase_id, medicine_id, batch_number, expiry_date, quantity, unit_cost)
    values (v_id, (v_item->>'medicine_id')::uuid, trim(v_item->>'batch_number'), (v_item->>'expiry_date')::date, v_qty, v_cost);
    v_total := v_total + v_qty * v_cost;
  end loop;
  update public.purchases set total = v_total where id = v_id;
  v_paid := least(greatest(round(coalesce(_paid, 0), 2), 0), v_total);
  if v_paid > 0 then
    insert into public.supplier_payments (supplier_id, purchase_id, amount, note, created_by)
    values (_supplier_id, v_id, v_paid, 'Paid with purchase #' || v_inv, auth.uid());
  end if;
  perform public._log('Created purchase', 'Purchase #' || v_inv || ', total ' || v_total);
  if _receive then perform public.receive_purchase(v_id); end if;
  return v_id;
end $$;

create or replace function public.return_purchase_item(_item_id uuid, _qty integer, _reason text)
returns void language plpgsql security definer set search_path = public as $$
declare v_it public.purchase_items; v_p public.purchases; v_b public.batches;
begin
  if not public.can_manage() then raise exception 'You do not have access to return purchases'; end if;
  if _qty is null or _qty <= 0 then raise exception 'Quantity must be at least 1'; end if;
  select * into v_it from public.purchase_items where id = _item_id for update;
  if not found then raise exception 'Item not found'; end if;
  select * into v_p from public.purchases where id = v_it.purchase_id for update;
  if v_p.status <> 'received' then raise exception 'Only received purchases can be returned'; end if;
  select * into v_b from public.batches where purchase_item_id = _item_id for update;
  if not found then raise exception 'Stock for this item was not found'; end if;
  if _qty > v_it.quantity - v_it.returned_qty then raise exception 'Cannot return more than was purchased'; end if;
  if _qty > v_b.quantity then raise exception 'Only % left in stock to return', v_b.quantity; end if;
  update public.batches set quantity = quantity - _qty where id = v_b.id;
  update public.purchase_items set returned_qty = returned_qty + _qty where id = _item_id;
  update public.purchases set returned_total = returned_total + _qty * v_it.unit_cost where id = v_p.id;
  insert into public.stock_movements (medicine_id, batch_id, type, quantity, reason, created_by, created_by_name)
  values (v_it.medicine_id, v_b.id, 'purchase_return', -_qty, coalesce(nullif(trim(_reason), ''), 'Returned to supplier'), auth.uid(), public._user_name());
  perform public._log('Returned purchase items', 'Purchase #' || v_p.invoice_no || ', qty ' || _qty);
end $$;

create or replace function public.stock_in(_medicine_id uuid, _batch_number text, _expiry_date date, _quantity integer, _unit_cost numeric)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_b uuid; v_name text;
begin
  if not public.can_manage() then raise exception 'You do not have access to change stock'; end if;
  if _quantity is null or _quantity <= 0 then raise exception 'Quantity must be at least 1'; end if;
  if coalesce(trim(_batch_number), '') = '' then raise exception 'Batch number is required'; end if;
  if _expiry_date is null then raise exception 'Expiry date is required'; end if;
  select name into v_name from public.medicines where id = _medicine_id;
  if not found then raise exception 'Medicine not found'; end if;
  insert into public.batches (medicine_id, batch_number, expiry_date, quantity, unit_cost)
  values (_medicine_id, trim(_batch_number), _expiry_date, _quantity, greatest(coalesce(_unit_cost, 0), 0)) returning id into v_b;
  insert into public.stock_movements (medicine_id, batch_id, type, quantity, reason, created_by, created_by_name)
  values (_medicine_id, v_b, 'stock_in', _quantity, 'Batch ' || trim(_batch_number), auth.uid(), public._user_name());
  perform public._log('Stock in', v_name || ' x' || _quantity);
  return v_b;
end $$;

create or replace function public.adjust_stock(_batch_id uuid, _new_quantity integer, _type text, _reason text)
returns void language plpgsql security definer set search_path = public as $$
declare v_b public.batches; v_name text; v_delta int;
begin
  if not public.can_manage() then raise exception 'You do not have access to change stock'; end if;
  if _type not in ('stock_out', 'adjustment') then raise exception 'Unknown stock change'; end if;
  if _new_quantity is null or _new_quantity < 0 then raise exception 'Quantity cannot be below zero'; end if;
  select * into v_b from public.batches where id = _batch_id for update;
  if not found then raise exception 'Batch not found'; end if;
  v_delta := _new_quantity - v_b.quantity;
  if v_delta = 0 then return; end if;
  if _type = 'stock_out' and v_delta > 0 then raise exception 'Stock out can only reduce stock'; end if;
  update public.batches set quantity = _new_quantity where id = _batch_id;
  select name into v_name from public.medicines where id = v_b.medicine_id;
  insert into public.stock_movements (medicine_id, batch_id, type, quantity, reason, created_by, created_by_name)
  values (v_b.medicine_id, _batch_id, _type, v_delta, coalesce(trim(_reason), ''), auth.uid(), public._user_name());
  perform public._log(case when _type = 'stock_out' then 'Stock out' else 'Stock adjustment' end, v_name || ' ' || v_delta);
end $$;

-- ============ reports (run with the caller's own access) ============
create or replace function public.dashboard_stats(_tz text)
returns jsonb language sql stable set search_path = public as $$
  select jsonb_build_object(
    'total_medicines', (select count(*) from public.medicines),
    'today_sales', (select coalesce(sum(total), 0) from public.sales
                    where (created_at at time zone _tz)::date = (now() at time zone _tz)::date),
    'month_revenue', (select coalesce(sum(total), 0) from public.sales
                      where date_trunc('month', created_at at time zone _tz) = date_trunc('month', now() at time zone _tz)),
    'low_stock', (select count(*) from public.medicine_stock where is_low),
    'expired', (select count(*) from public.batches where quantity > 0 and expiry_date < current_date),
    'expiring_soon', (select count(*) from public.batches where quantity > 0 and expiry_date >= current_date and expiry_date <= current_date + 60)
  )
$$;

create or replace function public.sales_by_day(_from date, _to date, _tz text)
returns table (day date, revenue numeric, cost numeric, profit numeric, invoices bigint)
language sql stable set search_path = public as $$
  with s as (
    select sa.id, (sa.created_at at time zone _tz)::date as day, sa.total,
           coalesce((select sum(si.quantity * si.unit_cost) from public.sale_items si where si.sale_id = sa.id), 0) as cost
    from public.sales sa
    where (sa.created_at at time zone _tz)::date between _from and _to
  )
  select d::date as day,
         coalesce(sum(s.total), 0) as revenue,
         coalesce(sum(s.cost), 0) as cost,
         coalesce(sum(s.total - s.cost), 0) as profit,
         count(s.id) as invoices
  from generate_series(_from, _to, interval '1 day') d
  left join s on s.day = d::date
  group by d order by d
$$;

create or replace function public.purchases_by_day(_from date, _to date, _tz text)
returns table (day date, total numeric, purchases bigint)
language sql stable set search_path = public as $$
  select (p.created_at at time zone _tz)::date as day,
         sum(p.total - p.returned_total) as total, count(*) as purchases
  from public.purchases p
  where p.status = 'received' and (p.created_at at time zone _tz)::date between _from and _to
  group by 1 order by 1
$$;

revoke execute on function public.has_role(uuid, public.app_role), public.is_staff(), public.can_manage(), public.is_admin(),
  public.create_sale(uuid, jsonb, numeric, numeric), public.receive_purchase(uuid),
  public.create_purchase(uuid, jsonb, numeric, boolean, text), public.return_purchase_item(uuid, integer, text),
  public.stock_in(uuid, text, date, integer, numeric), public.adjust_stock(uuid, integer, text, text),
  public.dashboard_stats(text), public.sales_by_day(date, date, text), public.purchases_by_day(date, date, text)
  from public, anon;
grant execute on function public.has_role(uuid, public.app_role), public.is_staff(), public.can_manage(), public.is_admin(),
  public.create_sale(uuid, jsonb, numeric, numeric), public.receive_purchase(uuid),
  public.create_purchase(uuid, jsonb, numeric, boolean, text), public.return_purchase_item(uuid, integer, text),
  public.stock_in(uuid, text, date, integer, numeric), public.adjust_stock(uuid, integer, text, text),
  public.dashboard_stats(text), public.sales_by_day(date, date, text), public.purchases_by_day(date, date, text)
  to authenticated, service_role;

insert into public.categories (name) values
  ('Tablet'), ('Capsule'), ('Syrup'), ('Injection'), ('Ointment'), ('Drops'), ('Inhaler'), ('Supplement');
