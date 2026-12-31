-- ============================================================================
-- ABElektronik Inventory V3.2: Smart Database-Driven Restock Recommendation RPC
-- 100% aditif & aman dijalankan di Supabase SQL Editor.
-- Tidak mengubah tabel/konfigurasi QRIS, tidak pernah mengekspos harga_modal.
-- ============================================================================

begin;

-- Indeks bantu untuk mempercepat agregasi penjualan keluar per toko & tanggal
create index if not exists history_store_kategori_tanggal_idx
  on public.history(store_id, kategori, tanggal desc);

create or replace function public.get_smart_restock_recommendations(
  p_store_id uuid,
  p_now timestamptz default now()
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := coalesce(p_now, now());
  v_result jsonb;
begin
  if (select auth.uid()) is null or public.current_store_role(p_store_id) is null then
    raise exception 'Akses toko ditolak' using errcode = '42501';
  end if;

  with sales as (
    select
      p.id as product_id,
      coalesce(sum(case when h.tanggal >= v_now - interval '7 days' then h.jumlah else 0 end), 0)::integer as sold_7d,
      coalesce(sum(case when h.tanggal >= v_now - interval '30 days' then h.jumlah else 0 end), 0)::integer as sold_30d,
      coalesce(sum(h.jumlah), 0)::integer as sold_90d,
      count(*) filter (where h.tanggal >= v_now - interval '7 days')::integer as tx_count_7d,
      count(*) filter (where h.tanggal >= v_now - interval '30 days')::integer as tx_count_30d,
      count(h.id)::integer as tx_count_90d,
      count(distinct case when h.tanggal >= v_now - interval '30 days'
        then (h.tanggal at time zone 'Asia/Jakarta')::date end)::integer as active_days_30d,
      max(h.tanggal) as last_sold_at
    from public.products p
    left join public.history h
      on h.store_id = p.store_id
     and h.kategori = 'keluar'
     and h.tanggal <= v_now
     and h.tanggal >= v_now - interval '90 days'
     and (h.product_id = p.id or (h.product_id is null and h.barcode = p.barcode))
    where p.store_id = p_store_id
    group by p.id
  ),
  ranked as (
    select
      p.id,
      p.nama_barang,
      p.brand,
      p.barcode,
      p.stok,
      s.sold_7d,
      s.sold_30d,
      s.sold_90d,
      s.tx_count_7d,
      s.tx_count_30d,
      s.tx_count_90d,
      s.active_days_30d,
      s.last_sold_at,
      greatest(s.sold_7d / 7.0, s.sold_30d / 30.0, (s.sold_90d / 90.0) * 0.7) as daily_velocity,
      max(s.sold_30d) over () as max_sold_30d,
      max(s.tx_count_30d) over () as max_tx_30d,
      count(*) filter (where s.sold_30d > 0) over () as active_seller_count,
      case
        when s.sold_30d > 0 then row_number() over (
          partition by (s.sold_30d > 0)
          order by s.sold_30d desc, s.tx_count_30d desc, s.sold_7d desc, p.stok asc, p.id asc
        )
        else null
      end as sales_rank
    from public.products p
    join sales s on s.product_id = p.id
    where p.store_id = p_store_id
  ),
  computed as (
    select
      r.*,
      greatest(5, ceil(r.daily_velocity * 21.0 * 1.25))::integer as target_stock,
      greatest(
        case when r.stok = 0 then 5 else 0 end,
        greatest(5, ceil(r.daily_velocity * 21.0 * 1.25))::integer - r.stok
      )::integer as suggested_qty,
      case
        when r.daily_velocity > 0 then round((r.stok / r.daily_velocity)::numeric, 1)
        else null
      end as days_until_empty,
      (
        r.sold_30d > 0 and (
          r.sales_rank <= greatest(3, ceil(r.active_seller_count * 0.25))
          or r.tx_count_30d >= 3
          or r.sold_7d >= 4
        )
      ) as is_best_seller
    from ranked r
  ),
  scored as (
    select
      c.*,
      case
        when c.stok = 0 then 'habis'
        when c.stok <= 5 then 'kritis'
        when (c.is_best_seller or (c.days_until_empty is not null and c.days_until_empty <= 14))
             and c.suggested_qty > 0 then 'laris'
        else null
      end as status,
      case
        when c.stok = 0 then 3
        when c.stok <= 5 then 2
        else 1
      end as legacy_priority,
      least(100, greatest(1, round((
        -- Demand Score (0–52): volume terjual + frekuensi dibeli + tren 7 hari + kebaruan
        (case
          when c.max_sold_30d > 0 and c.sold_30d > 0
            then 23.0 * ln(1.0 + c.sold_30d) / ln(1.0 + c.max_sold_30d)
          when c.sold_90d > 0 then 5.0
          else 0.0
        end)
        + (case
          when c.max_tx_30d > 0 and c.tx_count_30d > 0
            then 19.0 * ln(1.0 + c.tx_count_30d) / ln(1.0 + c.max_tx_30d)
          when c.tx_count_90d > 0 then 4.0
          else 0.0
        end)
        + (case when c.sold_7d > 0 and (c.sold_7d / 7.0) > (c.sold_30d / 30.0) then 2.5 else 0.0 end)
        + (case when c.active_days_30d >= 3 then 2.5 else 0.0 end)
        + (case
          when c.sold_7d > 0 then 5.0
          when c.last_sold_at is not null and c.last_sold_at >= v_now - interval '14 days' then 3.0
          when c.sold_30d > 0 then 1.5
          when c.sold_90d > 0 then 0.5
          else 0.0
        end)
        -- Stock Urgency Score (0–48): barang laris yang sudah habis/cepat habis selalu unggul di atas stok mati
        + (case
          when c.sold_30d > 0 then
            case
              when c.stok = 0 then 48.0
              when c.days_until_empty is not null and c.days_until_empty <= 3 then 38.0
              when (c.days_until_empty is not null and c.days_until_empty <= 7) or c.stok <= 2 then 32.0
              when (c.days_until_empty is not null and c.days_until_empty <= 14) or c.stok <= 5 then 25.0
              when c.days_until_empty is not null and c.days_until_empty <= 21 then 18.0
              else 12.0
            end
          when c.sold_90d > 0 then
            case
              when c.stok = 0 then 32.0
              when c.stok <= 2 then 24.0
              when c.stok <= 5 then 19.0
              else 12.0
            end
          else
            case
              when c.stok = 0 then 22.0
              else 14.0
            end
        end)
      )::numeric)::integer)) as priority_score
    from computed c
  ),
  final_rows as (
    select
      s.id,
      s.nama_barang as name,
      s.brand,
      s.barcode,
      s.stok as stock,
      s.sold_7d as "sold7",
      s.sold_30d as "sold30",
      s.sold_90d as "sold90",
      s.tx_count_7d as "txCount7",
      s.tx_count_30d as "txCount30",
      s.tx_count_90d as "txCount90",
      s.active_days_30d as "activeDays30",
      round(s.daily_velocity::numeric, 2) as "dailyVelocity",
      s.days_until_empty as "daysUntilEmpty",
      s.is_best_seller as "isBestSeller",
      s.last_sold_at as "lastSoldAt",
      s.target_stock as "targetStock",
      s.suggested_qty as "suggestedQty",
      s.status,
      s.legacy_priority as priority,
      s.priority_score as "priorityScore",
      case
        when s.priority_score >= 75 then 'sangat_prioritas'
        when s.priority_score >= 50 then 'prioritas'
        when s.priority_score >= 30 then 'perlu_stok'
        else 'pantau'
      end as "priorityTier",
      case
        when s.stok = 0 and s.sold_30d > 0
          then format('Laris & habis · %s× dibeli (%s unit / 30 hr)', s.tx_count_30d, s.sold_30d)
        when s.stok = 0 and s.sold_90d > 0
          then format('Stok habis · %s× dibeli dalam 90 hr', s.tx_count_90d)
        when s.stok = 0
          then 'Stok habis · belum ada penjualan 90 hr'
        when s.days_until_empty is not null and s.days_until_empty <= 7 and s.sold_30d > 0
          then format('Laris, habis ~%s hr · %s× dibeli (30 hr)', greatest(1, ceil(s.days_until_empty)::int), s.tx_count_30d)
        when s.stok <= 5 and s.sold_30d > 0
          then format('Menipis & laris · %s× dibeli (%s unit / 30 hr)', s.tx_count_30d, s.sold_30d)
        when s.stok <= 5 and s.sold_90d > 0
          then format('Stok menipis · %s× dibeli dalam 90 hr', s.tx_count_90d)
        when s.stok <= 5
          then 'Stok rendah · belum ada penjualan 90 hr'
        when s.days_until_empty is not null and s.days_until_empty <= 14
          then format('Produk laris, habis ~%s hr · %s× dibeli', greatest(1, ceil(s.days_until_empty)::int), s.tx_count_30d)
        else format('Paling laris · %s× dibeli (%s unit / 30 hr)', s.tx_count_30d, s.sold_30d)
      end as reason
    from scored s
    where s.status is not null
    order by
      s.priority_score desc,
      s.tx_count_30d desc,
      s.sold_30d desc,
      s.sold_7d desc,
      s.suggested_qty desc,
      s.stok asc,
      s.nama_barang asc
  )
  select coalesce(jsonb_agg(to_jsonb(final_rows)), '[]'::jsonb)
    into v_result
    from final_rows;

  return v_result;
end;
$$;

revoke all on function public.get_smart_restock_recommendations(uuid, timestamptz) from public, anon;
grant execute on function public.get_smart_restock_recommendations(uuid, timestamptz) to authenticated;

commit;
