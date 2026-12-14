# Serahan CTO: Kuizen LTI 1.3 untuk kuizen.fun

Dokumen ini cukup untuk mendaftar Kuizen dalam Moodle dan menyediakan pelayan tanpa membaca kod. Semua ujian dibuat pada Moodle 4.5.17 tempatan. Tiada apa-apa di bawah telah dijalankan pada kuizen.fun, VPS, pangkalan data produksi atau https://mooc.upsi.edu.my.

Status ujian tempatan (KZ-LTI-I2): 11 kes lulus selepas pembaikan (kes 1 daripada larian awal, kes 2 hingga 11 diulang). Kes 6: Moodle 4.5 memaparkan "Menunggu penilaian pendidik" pada lajur Feedback laporan pengguna, dengan gred "-".

## 1. Sebelum deploy (tugas CTO)

- [ ] Rebase tindanan LTI ke `origin/feat/live-quiz` dan nombor semula migrasi (seksyen 6).
- [x] Gabungkan pembaikan semakan G2 pusingan 1 (`2bfc1b4`, gabung `4268ec6`).
- [ ] Sahkan semakan semula Kzsec untuk G2. DB ujian tempatan masih memuat `0096` lama; muat semula sebelum ujian manual halaman urus.
- [ ] Sahkan `ENABLE_EMAIL_AUTOCONFIRM` pada Supabase. Jika hidup, `email_confirmed_at` tidak membuktikan pemilikan e-mel, sedangkan padanan akaun LTI bergantung padanya.
- [ ] Nilai Supabase Send Email Hook untuk menapis penerima `@lti.kuizen.invalid` di GoTrue.
- [ ] Semak nginx dan port aplikasi (seksyen 7).
- [ ] Semak risiko SSRF melalui DNS (dapatan G1 R3). Semakan URL platform hanya memeriksa nama hos dan IP literal, bukan alamat hasil DNS.
- [ ] Minta pentadbir Moodle MOOC UPSI mematikan `allowaccountssameemail` (Allow accounts with same email).

## 2. Pembolehubah persekitaran

Nama sahaja. Nilai rahsia diisi terus pada pelayan dan tidak disimpan dalam repo.

| Nama | Nilai atau bentuk | Catatan |
| --- | --- | --- |
| `LTI_PRIVATE_KEY_PEM` | RSA PKCS#8, sekurang-kurangnya 2048 bit | RAHSIA. Satu baris dengan `\n` atau berbilang baris berpetik. Tanpa kunci ini, pekerja penghantaran skor tidak bermula |
| `LTI_PRIVATE_KEY_KID` | Pengenal kunci, contoh `kuizen-2026-12` | Wajib bersama PEM |
| `LTI_RETIRED_PUBLIC_JWKS` | JSON kunci awam lama (seksyen 8) | Kosong jika belum pernah diputar |
| `LTI_TOOL_BASE_URL` | `https://kuizen.fun` | Nilai HTTPS lain ditolak |
| `LTI_AUTO_PENDING_ISSUERS` | `https://mooc.upsi.edu.my` | Platform daripada issuer ini yang belum berdaftar direkod sebagai Pending. Kosongkan untuk mematikan |
| `LTI_SIMPAN_BULAN` | `12` (1 hingga 120) | Log skor dipadam selepas tempoh ini; padanan ditolak dinyahnama, tidak dipadam |
| `LTI_FRAME_ANCESTORS` | `https://mooc.upsi.edu.my` | Disenaraikan dalam pelan dan `.env.example`, tetapi **tidak dibaca oleh kod**. Senarai `frame-ancestors` datang daripada platform berstatus Active |
| `LTI_ALLOW_LOCAL_HTTP` | **jangan tetapkan** | Untuk ujian tempatan sahaja; diabaikan apabila `NODE_ENV=production` |

LTI juga menggunakan pembolehubah Supabase sedia ada, termasuk `SUPABASE_SERVICE_ROLE_KEY`.

Jana kunci di luar repo:

```bash
openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 -out lti-private.pem
```

## 3. Nilai konfigurasi Moodle

| Medan Moodle | Nilai |
| --- | --- |
| Tool name | `Kuizen` |
| Tool URL | `https://kuizen.fun/lti/launch` |
| LTI version | LTI 1.3 |
| Public key type | Keyset URL |
| Public keyset URL | `https://kuizen.fun/lti/jwks` |
| Initiate login URL | `https://kuizen.fun/lti/login` |
| Redirection URI 1 | `https://kuizen.fun/lti/launch` |
| Redirection URI 2 | `https://kuizen.fun/lti/deeplink` |
| Tool configuration usage | Show in activity chooser and as a preconfigured tool |
| Default launch container | New window |
| Supports Deep Linking (Content-Item Message) | Ya |
| Content Selection URL | `https://kuizen.fun/lti/deeplink` |
| IMS LTI Assignment and Grade Services | Use this service for grade sync and column management |
| IMS LTI Names and Role Provisioning | Ikut pelan: hidupkan. Kod semasa hanya menyimpan URL-nya dan tidak mengambil senarai ahli (ujian dengan tetapan mati belum dibuat) |
| Share launcher's name with tool | Always |
| Share launcher's email with tool | Always |
| Accept grades from the tool | Always |

Halaman `/admin/lti` di Kuizen turut memaparkan Tool URL, Login URL, Redirect URI dan keyset URL untuk disalin.

## 4. Daftar dalam Moodle dan Kuizen

Pastikan migrasi dan env sudah dipasang dan `https://kuizen.fun/lti/jwks` memaparkan kunci sebelum mula.

1. **Moodle (pentadbir tapak):** Site administration > Plugins > External tool > Manage tools > **Configure a tool manually**. Isi nilai seksyen 3 dan simpan.
2. **Moodle:** buka **Tool configuration details** dan salin Platform ID, Client ID, Deployment ID, URL pengesahan (authentication request), URL token akses dan URL keyset platform.
3. **Kuizen (admin):** buka `/admin/lti` > **Add platform**. Tampal Issuer URL (Platform ID), Client ID, Deployment IDs (satu setiap baris) dan tiga URL platform. Simpan.
4. **Kuizen:** platform muncul sebagai **Pending**. Buka semula dengan **Edit** > **Approve** sehingga status **Active**.
5. **Padanan pendidik:** akaun admin, superadmin atau pendidik sedia ada tidak dipaut automatik melalui e-mel. Pelancaran pertama memaparkan "Your account needs approval by your instructor or a Kuizen administrator.". Luluskan di `/admin/lti` > **Pending matches**, kemudian lancarkan semula. Pendidik baharu yang dicipta melalui LTI pula perlu diluluskan seperti pendaftaran biasa. Untuk menjadi pendidik kelas, mereka mesti sudah pendidik kelas itu atau ditambah oleh pemiliknya.
6. **Kursus ke kelas:** selepas pelancaran pertama, kursus muncul di `/admin/lti` > **Courses**. Pilih **Kuizen class** dan **Save**.
7. **Aktiviti (pendidik dalam Moodle):** tambah aktiviti daripada alat Kuizen yang telah dikonfigurasi, klik **Select content** dan pilih kod topik. Dalam ujian tempatan, Moodle menolak aktiviti External tool yang dibuat tanpa alat berkonfigurasi.
8. **Markah lulus:** tetapkan **Grade to pass** 70. Untuk status siap aktiviti, hidupkan completion dan syarat lulus gred.

Kuiz mesti mempunyai kod topik dan mod Solo dihidupkan supaya peserta boleh menjawabnya. Tempoh sah markah ditetapkan admin mengikut kod topik di `/admin/lti` > **Topic validity**.

## 5. Gelagat yang perlu dijangka

- Markah dihantar melalui baris gilir. Pekerja berjalan setiap 30 saat, maksimum 5 cubaan.
- Kuiz bawah 70 dipaparkan Moodle sebagai "Completed (did not achieve pass grade)" (pangkah merah), bukan "belum lengkap". Percubaan lebih tinggi menaikkan markah.
- Portfolio yang belum dinilai dipaparkan tanpa gred, dengan maklum balas "Menunggu penilaian pendidik" (lajur Feedback). Maklum balas itu dikosongkan apabila markah dihantar.
- Skrip pihak ketiga (Bicarra, visitortracking) tidak dimuat pada `/lti/*` dan pada halaman seterusnya dalam tab yang sama, sehingga tab ditutup.
- Sesi daripada pelancaran LTI tamat apabila tab ditutup. Jika pelayar sudah log masuk ke akaun Kuizen lain, Kuizen bertanya sebelum menukar akaun.
- Selepas pencapaian luput, percubaan baharu yang lebih rendah boleh menurunkan markah Moodle (diterima CTO).

## 6. Urutan migrasi

`origin/feat/live-quiz` sudah menggunakan nombor 0087 hingga 0091. Migrasi LTI perlu dinombor semula mulai 0092 dengan **urutan kekal** seperti di bawah. Lajur "Cadangan" hanyalah cadangan; fail belum ditukar nama.

| Urutan | Nama dalam cawangan LTI | Cadangan |
| --- | --- | --- |
| 1 | `0087_domain_emel_lti.sql` | `0092` |
| 2 | `0087_lti_platform.sql` | `0093` |
| 3 | `0088_kod_topik.sql` | `0094` |
| 4 | `0089_lti_oidc.sql` | `0095` |
| 5 | `0090_portfolio_individu.sql` | `0096` |
| 6 | `0091_lti_identiti.sql` | `0097` |
| 7 | `0091_portfolio_pencapaian_dan_fail.sql` | `0098` |
| 8 | `0092_lti_admin.sql` | `0099` |
| 9 | `0092_lti_serahan.sql` | `0100` |
| 10 | `0093_portfolio_semakan_versi.sql` | `0101` |
| 11 | `0094_lti_skor.sql` | `0102` |
| 12 | `0095_lti_deeplink.sql` | `0103` |
| 13 | `0096_lti_urus.sql` | `0104` |
| 14 | `0097_lti_pencapaian_luput.sql` | `0105` |

- Jalankan migrasi `feat/live-quiz` dahulu, termasuk `0090_tutup_lubang_akses.sql`. Ia kebergantungan wajib untuk padanan pengguna (C1): tanpanya peserta yang dibuang boleh masuk semula sendiri.
- `0094_lti_skor` mesti kekal selepas `0091_portfolio_pencapaian_dan_fail` (backfill).
- Selepas migrasi terakhir: `notify pgrst, 'reload schema';`.
- Senarai ujian ada dalam `supabase/tests/KZ-LTI-*.sql`. Jalankan pada salinan ujian sahaja, bukan produksi. Semua ujian berjalan dalam transaksi yang digulung semula; `KZ-LTI-G2.sql` tidak memerlukan log skor dikosongkan.
- Gabungan migrasi `live-quiz` dan LTI **belum dijalankan**. Carian ringkas tidak menemui nama fungsi, polisi atau pencetus yang dikongsi.
- Migrasi yang sudah ada pada produksi tidak diketahui. Semak dahulu sebelum menjalankan apa-apa.

## 7. Semakan nginx

Ejen tidak membaca atau mengubah nginx. CTO perlu sahkan:

- [ ] `/lti/*` dan `/api/lti/*` tidak dicache oleh nginx.
- [ ] POST `application/x-www-form-urlencoded` merentas asal daripada Moodle diterima pada `/lti/login`, `/lti/launch` dan `/lti/deeplink` (tiada sekatan `Origin` atau WAF yang menolaknya).
- [ ] nginx tidak menimpa atau menambah `Content-Security-Policy`, `Referrer-Policy` atau `X-Frame-Options` pada `/lti/*`.
- [ ] `x-real-ip` ditulis ganti dengan alamat klien sebenar. Had kadar aplikasi bergantung padanya.
- [ ] Port aplikasi (3004) tidak terbuka ke luar.
- [ ] Had kadar nginx ditambah. Had dalam aplikasi disimpan dalam memori (`/lti/login` dan `/lti/launch` 300 seminit setiap IP, ramai pengguna kampus berkongsi IP di belakang NAT).

Semakan selepas deploy (selepas platform Active):

```bash
curl -sI https://kuizen.fun/lti/masuk
curl -s https://kuizen.fun/lti/jwks
```

Jangkaan: arahan pertama memaparkan `frame-ancestors 'self' https://mooc.upsi.edu.my`, `referrer-policy: no-referrer` dan tiada `set-cookie`. Arahan kedua memaparkan kunci awam dengan `kid` semasa.

## 8. Putaran kunci

Belum diuji pada pelayan sebenar. Format `LTI_RETIRED_PUBLIC_JWKS` diliputi oleh `scripts/selftest-lti-kunci.ts`.

1. Sebelum menukar, salin objek kunci semasa daripada `https://kuizen.fun/lti/jwks` (`kty`, `kid`, `n`, `e`).
2. Tambah `exp` (saat Unix, integer) pada objek itu. Cadangan: 7 hari dari sekarang.
3. Tetapkan `LTI_RETIRED_PUBLIC_JWKS={"keys":[{"kty":"RSA","kid":"<kid lama>","n":"<n>","e":"<e>","exp":<saat Unix>}]}`.
4. Tetapkan `LTI_PRIVATE_KEY_PEM` baharu dan `LTI_PRIVATE_KEY_KID` baharu (mesti berbeza), kemudian mula semula aplikasi.
5. Sahkan `/lti/jwks` memaparkan dua kunci, kemudian uji satu pelancaran dan satu penghantaran skor.
6. Kunci yang `exp`-nya sudah lepas tidak lagi disiarkan. Buang daripada env pada bila-bila masa selepas itu.

Jika kunci persendirian bocor, jangan masukkan kunci awamnya ke dalam senarai lama.

## 9. Belum dibuat atau belum disahkan

- Ujian dengan MOOC UPSI sebenar; versi Moodle mereka tidak diketahui.
- Pelancaran aktiviti dalam iframe atau Embed. Hanya New window diuji (pemilih **Select content** berjalan dalam tetingkap modal Moodle dan diuji).
- Paparan maklum balas "Menunggu penilaian pendidik" dalam laporan gred pendidik (grader report) dan pada MOOC UPSI. Hanya laporan pengguna Moodle 4.5.17 tempatan diperiksa.
- Sekatan skrip pihak ketiga diuji pada pelayan dev tempatan, belum pada build produksi.
- Luput kod serahan selepas 60 saat tidak ditunggu dalam ujian tempatan; guna semula kod ditolak.
- Panggilan NRPS.
- `npm run lint` gagal pada kod sedia ada di luar LTI.
- Pelancaran ditolak 30 saat selepas pengambilan JWKS platform gagal walaupun kunci dalam cache masih sah (tunda, rendah).
- Tab lain boleh menukar akaun tab LTI; pelayar tanpa sesi tidak diminta pengesahan (tunda, rendah).
