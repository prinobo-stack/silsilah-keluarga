# Hasil pemeriksaan

- Build TypeScript + Vite berhasil.
- 20 pemeriksaan domain, ZIP cadangan, privasi pohon publik, dan sandi acak berhasil.
- 13 pemeriksaan integrasi HTTP server berhasil dengan mesin PostgreSQL PGlite lokal melalui adapter pengujian. Meliputi aktivasi, sesi HttpOnly, akun anggota, hak akses, revisi bersamaan, usulan/penolakan, foto usulan, pencabutan akses, perubahan sandi dan logout.
- PGlite memeriksa SQL PostgreSQL dan alur aplikasi; adapter pengujian tidak memeriksa jaringan TLS Neon atau perilaku advisory lock lintas koneksi PostgreSQL. Pemeriksaan itu masih perlu dilakukan setelah pemasangan.
- Belum dipasang ke GitHub, Render, atau Neon pengguna; belum ada data pengguna yang dipindahkan.
- APK dan integrasi Google Sheets belum diubah dalam paket ini.

## Ruang keluarga privat (Desember 2026)

- Akun Yaabaniina lama tidak memakai kode keluarga dan tetap pada skema PostgreSQL lama.
- Pendaftaran membuat kode acak dan skema yang terpisah. Kode keluarga adalah alamat ruang, bukan kata sandi. Undangan berlaku satu kali selama 24 jam. Pemilik lama sebagai Super Admin dapat melihat direktori, bukan isi pohon keluarga baru.
- Pada Netlify Yaabaniina, pendaftaran terbuka jika pemilik lama sudah aktif dan database mendukung pembuatan skema. Setel environment variable **fungsi** `FAMILY_REGISTRATION_ENABLED=false` untuk menghentikan pembuatan dan pendaftaran via undangan; akun yang sudah ada tetap dapat login dengan kode ruang.
- Render dan pemasangan lain perlu pengaturan `FAMILY_REGISTRATION_ENABLED=true` secara eksplisit. Jangan jalankan tes terhadap database produksi.
- Tes integrasi menggunakan dua database kosong yang terpisah: `TEST_DATABASE_URL` dan `TEST_SPACES_DATABASE_URL`. Jalankan `npm run build` dan `npm test` dengan kedua pengaturan.
