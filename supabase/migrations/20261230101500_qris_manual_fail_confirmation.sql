-- ============================================================================
-- ABElektronik Inventory V3.1: Manual QRIS Failed/Cancelled Confirmation RPC
-- 100% aditif & aman dijalankan di Supabase SQL Editor.
-- Tidak mengubah fungsi/konfigurasi QRIS yang sudah ada (confirm_qris_payment,
-- create_qris_payment_record, settle_qris_payment tetap 100% utuh).
-- ============================================================================

begin;

create or replace function public.fail_qris_payment(
  p_payment_id uuid,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_payment public.qris_payments;
  v_reason text;
begin
  if (select auth.uid()) is null then
    raise exception 'Sesi login tidak valid' using errcode = '42501';
  end if;

  select * into v_payment
    from public.qris_payments
   where id = p_payment_id
   for update;

  if not found then
    raise exception 'Transaksi QRIS tidak ditemukan';
  end if;

  if public.current_store_role(v_payment.store_id) not in ('owner', 'manager')
     and not (public.current_store_role(v_payment.store_id) = 'cashier' and v_payment.created_by = (select auth.uid())) then
    raise exception 'Akses transaksi QRIS ditolak' using errcode = '42501';
  end if;

  if v_payment.status = 'failed' then
    return jsonb_build_object(
      'status', 'failed',
      'duplicate', true,
      'failure_reason', v_payment.failure_reason
    );
  end if;

  if v_payment.status = 'paid' then
    raise exception 'Transaksi QRIS sudah lunas dan tidak dapat ditandai gagal dari sini';
  end if;

  if v_payment.status not in ('creating', 'pending', 'expired') then
    raise exception 'Status transaksi QRIS tidak dapat ditandai gagal';
  end if;

  v_reason := left(
    coalesce(nullif(trim(coalesce(p_reason, '')), ''), 'Dibatalkan / transaksi QRIS gagal (konfirmasi user)'),
    500
  );

  update public.qris_payments
     set status = 'failed',
         provider_status = 'manual_failed',
         confirmation_source = 'manual',
         paid_at = null,
         failure_reason = v_reason
   where id = v_payment.id;

  return jsonb_build_object(
    'status', 'failed',
    'duplicate', false,
    'failure_reason', v_reason
  );
end;
$$;

revoke all on function public.fail_qris_payment(uuid, text) from public, anon;
grant execute on function public.fail_qris_payment(uuid, text) to authenticated;

commit;
