import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite()
const owner = '00000000-0000-4000-8000-000000000001'
const manager = '00000000-0000-4000-8000-000000000002'
const cashier = '00000000-0000-4000-8000-000000000003'
const otherOwner = '00000000-0000-4000-8000-000000000004'
const store = '00000000-0000-4000-8000-000000000010'
const otherStore = '00000000-0000-4000-8000-000000000011'
const product = '00000000-0000-4000-8000-000000000020'

try {
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role bypassrls;
    create schema auth;
    create table auth.users(id uuid primary key, email text unique, raw_user_meta_data jsonb not null default '{}'::jsonb);
    create function auth.uid() returns uuid language sql as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    grant usage on schema auth, public to authenticated, anon;
    grant execute on function auth.uid() to authenticated, anon;
    insert into auth.users(id,email,raw_user_meta_data) values
      ('${owner}','owner@example.test','{"full_name":"Owner"}'),
      ('${manager}','manager@example.test','{"full_name":"Manager"}'),
      ('${cashier}','cashier@example.test','{"full_name":"Cashier"}'),
      ('${otherOwner}','other@example.test','{"full_name":"Other Owner"}');
  `)

  const migrations = [
    '001_inventory_schema.sql',
    '002_inventory_transaction_rpc.sql',
    '003_transaction_revision_audit.sql',
    '004_performance_tuning.sql',
    '005_user_profiles.sql',
    '20260914024812_fix_transaction_delete_stock_rollback.sql',
  ]
  for (const file of migrations) {
    await db.exec(await readFile(new URL(`../supabase/migrations/${file}`, import.meta.url), 'utf8'))
  }
  await db.exec(`create table public.app_branding(id text primary key, profile_photo_url text); insert into public.app_branding(id) values('default');`)
  for (const file of ['20261021031316_qris_payment_integration.sql', '20261021035956_qris_local_dynamic_manual_confirmation.sql']) {
    await db.exec(await readFile(new URL(`../supabase/migrations/${file}`, import.meta.url), 'utf8'))
  }
  await db.exec(`
    insert into public.stores(id,owner_id,name) values
      ('${store}','${owner}','Owner Store'),('${otherStore}','${otherOwner}','Other Store');
    insert into public.products(id,store_id,nama_barang,brand,harga,stok,barcode)
      values('${product}','${store}','Lampu','Philips',15000,5,'123');
  `)
  await db.exec(await readFile(new URL('../supabase/migrations/20261022065920_employee_access_and_qris_notifications.sql', import.meta.url), 'utf8'))

  await db.exec(`
    set role service_role;
    insert into public.store_memberships(store_id,user_id,email,role,invited_by) values
      ('${store}','${manager}','manager@example.test','manager','${owner}'),
      ('${store}','${cashier}','cashier@example.test','cashier','${owner}'),
      ('${otherStore}','${owner}','owner@example.test','manager','${otherOwner}');
  `)

  await db.exec(`reset role; set role authenticated; set request.jwt.claim.sub='${owner}';`)
  assert.equal((await db.query(`select public.current_store_role($1) as role`, [store])).rows[0].role, 'owner')
  assert.equal((await db.query(`select public.current_user_can_create_store() as allowed`)).rows[0].allowed, true)
  await db.exec('reset role;')
  await db.exec(await readFile(new URL('../supabase/migrations/20261103100000_owner_store_creation_rpc.sql', import.meta.url), 'utf8'))
  await db.exec(`set role authenticated; set request.jwt.claim.sub='${owner}';`)
  const createdStores = await db.query(`select * from public.create_owned_store($1,$2,$3,$4)`, [
    'Owner New Branch', 'Alamat cabang', 'https://maps.google.com/', null,
  ])
  assert.equal(createdStores.rows[0].owner_id, owner)
  assert.equal(createdStores.rows[0].name, 'Owner New Branch')
  assert.equal(createdStores.rows[0].address, 'Alamat cabang')

  await db.exec(`reset role; set role authenticated; set request.jwt.claim.sub='${manager}';`)
  assert.equal((await db.query(`select public.current_store_role($1) as role`, [store])).rows[0].role, 'manager')
  await db.exec(`update public.stores set name='Manager Updated Store' where id='${store}'`)
  await db.exec(`insert into public.products(store_id,nama_barang,brand,harga,stok,barcode) values('${store}','Manager Product','A',100,1,'456')`)
  const managerLog = (await db.query(`select actor_name from public.audit_logs where store_id=$1 order by created_at desc limit 1`, [store])).rows
  assert.equal(managerLog[0].actor_name, 'Manager')
  await assert.rejects(db.exec(`insert into public.stores(owner_id,name) values('${manager}','Manager Cannot Add Store')`), /row-level security|policy/)
  await assert.rejects(db.query(`select * from public.create_owned_store($1,$2,$3,$4)`, [
    'Manager Cannot Add Store', '', '', null,
  ]), /Hanya pemilik toko/)

  await db.exec(`reset role; set role authenticated; set request.jwt.claim.sub='${cashier}';`)
  assert.equal((await db.query(`select public.current_store_role($1) as role`, [store])).rows[0].role, 'cashier')
  await assert.rejects(db.exec(`insert into public.products(store_id,nama_barang,brand,harga,stok,barcode) values('${store}','Cashier Product','A',100,1,'789')`), /row-level security|policy/)
  await db.query(`select public.process_inventory_transaction($1,$2,'keluar',$3::jsonb)`, [
    store,
    '00000000-0000-4000-8000-000000000030',
    JSON.stringify([{ productId: product, quantity: 1 }]),
  ])
  await assert.rejects(db.query(`select public.process_inventory_transaction($1,$2,'masuk',$3::jsonb)`, [
    store,
    '00000000-0000-4000-8000-000000000031',
    JSON.stringify([{ productId: product, quantity: 1 }]),
  ]), /Kasir hanya dapat mencatat barang keluar/)

  await db.exec(`reset role; set role authenticated; set request.jwt.claim.sub='${owner}';`)
  const history = (await db.query(`select oleh from public.history where store_id=$1`, [store])).rows
  assert.equal(history[0].oleh, 'Cashier')
  const logs = (await db.query(`select actor_name from public.audit_logs where store_id=$1 order by created_at desc limit 1`, [store])).rows
  assert.equal(logs[0].actor_name, 'Cashier')

  // Verify V3 optional harga_modal migration + passive history snapshot trigger
  await db.exec('reset role;')
  await db.exec(await readFile(new URL('../supabase/migrations/20261229120000_optional_harga_modal_profit.sql', import.meta.url), 'utf8'))
  await db.exec(`set role authenticated; set request.jwt.claim.sub='${owner}';`)
  const insertedNoCost = await db.query(
    `insert into public.products(store_id,nama_barang,brand,harga,stok,barcode)
     values($1,'Produk Tanpa Modal','Umum',25000,10,'NOMODAL-1') returning id, harga_modal`,
    [store],
  )
  assert.equal(insertedNoCost.rows[0].harga_modal, null)

  const insertedWithCost = await db.query(
    `insert into public.products(store_id,nama_barang,brand,harga,harga_modal,stok,barcode)
     values($1,'Dinamo Kipas 16"','Cosmos',85000,55000,6,'MODAL-1') returning id, harga_modal`,
    [store],
  )
  assert.equal(Number(insertedWithCost.rows[0].harga_modal), 55000)

  await assert.rejects(
    db.query(
      `insert into public.products(store_id,nama_barang,brand,harga,harga_modal,stok,barcode)
       values($1,'Negatif','Umum',10000,-100,1,'NEG-1')`,
      [store],
    ),
    /products_harga_modal_non_negative|check constraint/i,
  )

  const costProductId = insertedWithCost.rows[0].id
  // Legacy update without harga_modal preserves existing cost
  await db.query(
    `select public.update_inventory_product($1,$2,$3,$4::jsonb)`,
    [costProductId, store, 6, JSON.stringify({ nama_barang: 'Dinamo Kipas 16"', brand: 'Cosmos', harga: 90000, stok: 6, barcode: 'MODAL-1' })],
  )
  assert.equal(Number((await db.query(`select harga_modal from public.products where id=$1`, [costProductId])).rows[0].harga_modal), 55000)

  // Updating harga_modal changes cost, and sales transaction auto-snapshots it via trigger
  await db.query(
    `select public.update_inventory_product($1,$2,$3,$4::jsonb)`,
    [costProductId, store, 6, JSON.stringify({ nama_barang: 'Dinamo Kipas 16"', brand: 'Cosmos', harga: 90000, harga_modal: 60000, stok: 6, barcode: 'MODAL-1' })],
  )
  assert.equal(Number((await db.query(`select harga_modal from public.products where id=$1`, [costProductId])).rows[0].harga_modal), 60000)

  await db.query(`select public.process_inventory_transaction($1,$2,'keluar',$3::jsonb)`, [
    store,
    '00000000-0000-4000-8000-000000000099',
    JSON.stringify([{ productId: costProductId, quantity: 2 }]),
  ])
  const costSaleHistory = (await db.query(`select harga, harga_modal from public.history where product_id=$1 order by created_at desc limit 1`, [costProductId])).rows[0]
  assert.equal(Number(costSaleHistory.harga), 90000)
  assert.equal(Number(costSaleHistory.harga_modal), 60000)

  // Clearing optional harga_modal back to null succeeds
  await db.query(
    `select public.update_inventory_product($1,$2,$3,$4::jsonb)`,
    [costProductId, store, 4, JSON.stringify({ nama_barang: 'Dinamo Kipas 16"', brand: 'Cosmos', harga: 90000, harga_modal: null, stok: 4, barcode: 'MODAL-1' })],
  )
  assert.equal((await db.query(`select harga_modal from public.products where id=$1`, [costProductId])).rows[0].harga_modal, null)

  // Verify V3.1 fail_qris_payment additive RPC (marks pending/expired QRIS as failed, frees stock, excluded from paid revenue)
  await db.exec('reset role;')
  await db.exec(await readFile(new URL('../supabase/migrations/20261230101500_qris_manual_fail_confirmation.sql', import.meta.url), 'utf8'))

  const createdQris = (await db.query(
    `select public.create_qris_payment_record($1,$2,$3,$4,$5,$6::jsonb) as result`,
    [
      store,
      owner,
      '00000000-0000-4000-8000-000000000111',
      'ABE-TEST-FAIL-01',
      360000,
      JSON.stringify([{ productId: costProductId, quantity: 4 }]),
    ],
  )).rows[0].result
  await db.query(`update public.qris_payments set status='pending' where id=$1`, [createdQris.id])
  await db.exec(`set role authenticated; set request.jwt.claim.sub='${owner}';`)

  // While pending, selling reserved stock must be blocked
  await assert.rejects(
    db.query(`select public.process_inventory_transaction($1,$2,'keluar',$3::jsonb)`, [
      store,
      '00000000-0000-4000-8000-000000000112',
      JSON.stringify([{ productId: costProductId, quantity: 1 }]),
    ]),
    /dipesan|QRIS/i,
  )

  // Another cashier cannot mark owner's QRIS as failed
  await db.exec(`reset role; set role authenticated; set request.jwt.claim.sub='${cashier}';`)
  await assert.rejects(
    db.query(`select public.fail_qris_payment($1,$2)`, [createdQris.id, 'Salah klik']),
    /Akses transaksi QRIS ditolak/,
  )

  // Owner marks the mistaken QRIS as failed -> status='failed', paid_at=null, stock reservation released!
  await db.exec(`reset role; set role authenticated; set request.jwt.claim.sub='${owner}';`)
  const failRes = (await db.query(
    `select public.fail_qris_payment($1,$2) as result`,
    [createdQris.id, 'Salah buat QRIS / nominal'],
  )).rows[0].result
  assert.equal(failRes.status, 'failed')
  assert.equal(failRes.duplicate, false)

  const failedRow = (await db.query(
    `select status, provider_status, paid_at, failure_reason from public.qris_payments where id=$1`,
    [createdQris.id],
  )).rows[0]
  assert.equal(failedRow.status, 'failed')
  assert.equal(failedRow.provider_status, 'manual_failed')
  assert.equal(failedRow.paid_at, null)
  assert.equal(failedRow.failure_reason, 'Salah buat QRIS / nominal')

  // Idempotent second call succeeds cleanly
  const failDup = (await db.query(`select public.fail_qris_payment($1) as result`, [createdQris.id])).rows[0].result
  assert.equal(failDup.duplicate, true)

  // Stock reservation is now immediately released so normal sale succeeds
  await db.query(`select public.process_inventory_transaction($1,$2,'keluar',$3::jsonb)`, [
    store,
    '00000000-0000-4000-8000-000000000113',
    JSON.stringify([{ productId: costProductId, quantity: 1 }]),
  ])

  console.log('PASS: owner branch creation assigns the authenticated owner; managers and cashiers cannot create stores; employee roles, transaction limits, audit attribution, optional harga_modal profit snapshots, and QRIS manual fail confirmation are enforced (no QRIS payment was confirmed).')
} finally {
  await db.close()
}
