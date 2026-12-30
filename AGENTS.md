---
description: Permanent release, in-app auto-update, and protected invariant rules for ABElektronik Inventory. Always active for every task in this repository.
---

# ABElektronik Inventory — Aturan Permanen Proyek

Seluruh aturan di bawah ini **wajib dipatuhi secara otomatis di setiap sesi/prompt** tanpa perlu diingatkan ulang oleh pemilik proyek.

## 1. Aturan Wajib Update Aplikasi Otomatis (In-App Update Tanpa Uninstall)

Pemilik proyek menginginkan seluruh pembaruan aplikasi Android dikirim langsung dari dalam aplikasi **tanpa uninstall** dan **otomatis memunculkan modal update** begitu user baru membuka APK atau baru login.

### A. Perilaku Wajib di Kode Aplikasi
- `src/App.tsx` wajib tetap memasang `<AppUpdatePrompt />` di level root aplikasi.
- `src/components/app-update-prompt.tsx` wajib mempertahankan perilaku berikut:
  - **Cek otomatis instan saat cold-start / baru buka APK / baru login** (mengabaikan cooldown `30 menit` pada pemeriksaan startup pertama; cooldown hanya untuk pengecekan latar belakang dalam sesi yang sama).
  - Jika versi lebih baru tersedia, **otomatis menampilkan modal update** yang memuat: judul & nomor versi baru, **daftar catatan pembaruan (Yang Baru)**, tombol langsung **`Update sekarang`** (download & install APK tanpa uninstall), dan tombol **`Nanti`**.
  - Dismiss (`Nanti` / tutup dialog) wajib disimpan di **`sessionStorage`** (bukan `localStorage` permanen) agar modal **otomatis muncul kembali** saat user membuka ulang APK / login ulang selama belum diperbarui.
  - `AppUpdatePrompt` memiliki **prioritas modal #1** di atas `ReleaseNotesPrompt` agar tidak bertabrakan.
- `src/lib/app-update-service.ts` membaca manifest publik `public/app-update.json` pada branch `feat/qris-dynamic-midtrans` (dengan fallback `releases/latest` saat cek manual di halaman Update Aplikasi).

### B. Prosedur Wajib Setiap Rilis Versi Baru (`vX.Y.Z`)
1. **Jangan pernah mengganti `applicationId`** — wajib tetap `com.abelektronik.inventory`.
2. **Wajib naikkan versi:** perbarui `package.json` (`version`), `android/app/build.gradle` (`versionCode` wajib lebih tinggi dari rilis sebelumnya & `versionName`), serta `CURRENT_RELEASE_SUMMARY` di `src/lib/release-notes.ts`.
3. **Wajib pakai signing certificate / keystore yang SAMA persis** (`SHA-256: 779bedb267c3fe50dc2e440e2fe6ee56988803fbb39c767f54c64ee1ade4139d`) agar Android mengizinkan update menimpa aplikasi lama tanpa uninstall:
   - Build lokal memakai `scripts/build-android-update.ps1` dengan `%USERPROFILE%\.android\debug.keystore` (`alias=androiddebugkey`) dan verifikasi dengan `apksigner verify --print-certs`.
   - **Dilarang keras** membuat keystore baru untuk rilis update.
4. **Deskripsi rilis tidak boleh kosong:** selalu sertakan catatan pembaruan (bullet points bahasa Indonesia yang jelas) pada tag/GitHub Release `vX.Y.Z` dan `public/app-update.json` agar tampil lengkap di modal update dan halaman **Yang Baru**.
5. **Urutan aman publikasi feed:**
   - Commit & push kode + tag `vX.Y.Z` ke branch `feat/qris-dynamic-midtrans` (gunakan `[skip ci]` pada commit jika secret keystore GitHub Actions belum diset).
   - Pastikan asset `ABElektronik-Inventory.apk` & `ABElektronik-Inventory.apk.sha256` di GitHub Release `vX.Y.Z` sudah terverifikasi aktif (`HTTP 200`) **terlebih dahulu**, baru kemudian perbarui & push `public/app-update.json` ke `vX.Y.Z` agar pengguna lama tidak terkena error 404 saat mengunduh.

## 2. Empat Aturan Keras (Dilarang Diubah / Dirusak)

1. **Karakter Kucing Putih Login:** Jangan mengubah aset `public/white-cat-login-poses.png` maupun logika buka/tutup mata pada `src/components/auth-gate.tsx` (mata terbuka saat mengetik email, menutup mata saat mengetik password).
2. **Animasi Print / Cetak Struk & PDF:** Jangan mengubah animasi cetak/PDF maupun template resi pada `src/lib/receipt-animation.ts`, `src/lib/receipt-print-animation.ts`, `src/lib/receipt-print-template.ts`, `src/lib/pdf.ts`, `src/lib/thermal-printer.ts`, dan `src/components/printer/thermal-print-controller.tsx`.
3. **Konfigurasi & Logika Inti QRIS:** Jangan mengubah konfigurasi QRIS, Edge Functions (`supabase/functions/*`), listener notifikasi GoPay, payload, suara QRIS, maupun fungsi SQL inti (`create_qris_payment_record`, `settle_qris_payment`, `confirm_qris_payment`) tanpa perintah eksplisit. Transaksi QRIS yang ditandai gagal (`fail_qris_payment`) tidak boleh pernah dihitung ke Total Pendapatan QRIS.
4. **Privasi Mutlak `Harga Modal` (`harga_modal`):** Bersifat opsional (`NULL` diperbolehkan) dan **100% pribadi untuk pengelola (`owner`/`manager`)**. **Dilarang keras** menampilkan `harga_modal` pada keranjang, alur transaksi/pembayaran, dialog transaksi selesai, pratinjau resi digital, struk thermal (ESC/POS), resi PDF, pencarian Spotlight, maupun akun kasir (`cashier`).

## 3. Kebersihan Git & Verifikasi Wajib

- Branch rilis & feed aktif: `feat/qris-dynamic-midtrans`.
- Jangan pernah men-commit folder lokal `desain-mobile/`, file `.apk`, atau file keystore/secret.
- Sebelum setiap commit/rilis, wajib jalankan dan pastikan lulus: `npm run lint`, `npm run build`, `npm run test:db`, `npm run test:employee-access`, `npm run test:qris`, serta tes Playwright E2E terkait.
