-- ============================================================================
-- ABElektronik Inventory V3: Optional Cost Price (harga_modal) & Profit Support
-- Aman untuk dijalankan di Supabase SQL Editor. Tidak mengubah logika/tabel QRIS.
-- ============================================================================

begin;

-- 1. Tambah kolom opsional harga_modal pada tabel products (boleh NULL)
alter table public.products
  add column if not exists harga_modal numeric(16,2) null;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'products_harga_modal_non_negative'
      and conrelid = 'public.products'::regclass
  ) then
    alter table public.products
      add constraint products_harga_modal_non_negative
      check (harga_modal is null or harga_modal >= 0);
  end if;
end $$;

-- 2. Tambah kolom opsional snapshot harga_modal pada tabel history (boleh NULL)
--    Menjaga akurasi profit historis walau harga modal produk berubah di masa depan.
alter table public.history
  add column if not exists harga_modal numeric(16,2) null;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'history_harga_modal_non_negative'
      and conrelid = 'public.history'::regclass
  ) then
    alter table public.history
      add constraint history_harga_modal_non_negative
      check (harga_modal is null or harga_modal >= 0);
  end if;
end $$;

-- 3. Trigger pasif BEFORE INSERT pada public.history:
--    Otomatis menyalin products.harga_modal ke history.harga_modal saat transaksi dicatat
--    (termasuk transaksi tunai, restock, voice, DAN QRIS tanpa mengubah fungsi QRIS).
create or replace function public.fill_history_harga_modal()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.harga_modal is null and new.product_id is not null then
    select p.harga_modal
      into new.harga_modal
      from public.products p
     where p.id = new.product_id;
  end if;
  return new;
end;
$$;

drop trigger if exists history_fill_harga_modal on public.history;
create trigger history_fill_harga_modal
  before insert on public.history
  for each row
  execute function public.fill_history_harga_modal();

-- 4. Perbarui update_inventory_product dengan signature yang SAMA PERSIS
--    (100% kompatibel mundur: jika app versi lama tidak mengirim harga_modal, nilai lama dipertahankan).
create or replace function public.update_inventory_product(
  p_id uuid,
  p_store_id uuid,
  p_expected_stock integer,
  p_product jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old public.products;
  v_new public.products;
  v_history public.history;
  v_delta integer;
  v_actor_name text;
  v_harga_modal numeric(16,2);
begin
  if public.current_store_role(p_store_id) not in ('owner', 'manager') then
    raise exception 'Akses toko ditolak' using errcode = '42501';
  end if;

  select coalesce(nullif(u.raw_user_meta_data->>'full_name', ''), u.email, auth.uid()::text)
    into v_actor_name
    from auth.users u
   where u.id = auth.uid();
  v_actor_name := coalesce(v_actor_name, auth.uid()::text);

  perform 1 from public.stores where id = p_store_id for update;

  select * into v_old
    from public.products
   where id = p_id and store_id = p_store_id
   for update;
  if not found then
    raise exception 'Produk tidak ditemukan';
  end if;

  if p_expected_stock is distinct from v_old.stok then
    raise exception 'Stok berubah. Muat ulang produk sebelum mengedit.';
  end if;

  if (p_product->>'stok')::numeric <> trunc((p_product->>'stok')::numeric) then
    raise exception 'Stok harus bilangan bulat';
  end if;

  if p_product ? 'harga_modal' then
    v_harga_modal := nullif(trim(coalesce(p_product->>'harga_modal', '')), '')::numeric;
    if v_harga_modal is not null and v_harga_modal < 0 then
      raise exception 'Harga modal tidak boleh negatif';
    end if;
  else
    v_harga_modal := v_old.harga_modal;
  end if;

  v_delta := (p_product->>'stok')::integer - v_old.stok;

  update public.products
     set nama_barang = p_product->>'nama_barang',
         brand       = p_product->>'brand',
         harga       = (p_product->>'harga')::numeric,
         harga_modal = v_harga_modal,
         stok        = (p_product->>'stok')::integer,
         barcode     = p_product->>'barcode'
   where id = p_id
  returning * into v_new;

  if v_delta <> 0 then
    perform set_config('app.audit_actor_id', auth.uid()::text, true);
    insert into public.history(
      store_id, product_id, barcode, nama_barang, brand,
      kategori, jumlah, harga, harga_modal, keterangan, oleh
    )
    values (
      p_store_id, p_id, v_new.barcode, v_new.nama_barang, v_new.brand,
      case when v_delta > 0 then 'masuk' else 'keluar' end,
      abs(v_delta), v_new.harga, v_new.harga_modal,
      'Koreksi stok melalui edit produk', v_actor_name
    )
    returning * into v_history;
  end if;

  return jsonb_build_object(
    'products', jsonb_build_array(to_jsonb(v_new)),
    'history', case when v_delta <> 0 then jsonb_build_array(to_jsonb(v_history)) else '[]'::jsonb end
  );
end;
$$;

revoke all on function public.update_inventory_product(uuid, uuid, integer, jsonb) from public, anon;
grant execute on function public.update_inventory_product(uuid, uuid, integer, jsonb) to authenticated;

commit;
