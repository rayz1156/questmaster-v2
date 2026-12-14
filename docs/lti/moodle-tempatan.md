# Moodle dan Kuizen untuk ujian LTI tempatan

KZ-LTI-I1 menyediakan satu makmal Windows dengan Docker Desktop (bekas Linux), PowerShell dan Node.js. Gunakan worktree tiket sebagai direktori semasa. Semua jilid Docker menggunakan awalan projek tiket. Arkib Moodle, konfigurasi Supabase dan kunci ujian disimpan di `%LOCALAPPDATA%\Kuizen-LTI-I1`.

| Perkhidmatan | Alamat dari Windows | Alamat dari Moodle |
| --- | --- | --- |
| Moodle 4.5.17 | `http://localhost:18080` | `http://localhost:18080` ialah URL kanonik dalam pelayar Windows |
| Kuizen dalam mod pembangunan | `http://localhost:13000` | `http://host.docker.internal:13000` |
| API Supabase | `http://127.0.0.1:55431` | |
| PostgreSQL Supabase 15.8 | `127.0.0.1:55432` | |

Port 13000 menggantikan port 3000 yang sedang digunakan pada laptop ini. Periksa port 18080, 13000, 55431 dan 55432 sebelum mula. Jika berlaku pertindihan, bebaskan port yang diperlukan atau laraskan tetapan port dan URL yang berkaitan serentak. PostgreSQL Moodle hanya tersedia dalam rangkaian Docker projeknya.

## 1. Sediakan Docker dan mula

1. Pasang Docker Desktop untuk Windows dengan bekas Linux. Mula Docker Desktop dan sahkan `docker --context desktop-linux version` memaparkan bahagian pelayan. Pasang Git dan Node.js untuk menjalankan Kuizen.
2. Semak bahawa `C:\Users\Hariz\hermes-briefs\kuizen\skema-production.sql` ialah hasil `pg_dump --schema-only` yang sudah tersedia di laptop. Jalankan arahan ini dari akar worktree. Jika fail berada di tempat lain, tambah `-Skema '<laluan>'`.

```powershell
.\docs\lti\kuizen-lti.ps1 -Tindakan Mula
.\docs\lti\kuizen-lti.ps1 -Tindakan Kunci
.\docs\lti\kuizen-lti.ps1 -Tindakan Benih
.\docs\lti\kuizen-lti.ps1 -Tindakan Benih
.\docs\lti\kuizen-lti.ps1 -Tindakan Semak
```

Moodle menggunakan imej `moodlehq/moodle-php-apache:8.3` dan `postgres:16.14`. Skrip menyemak SHA-256 arkib Moodle pada komit `9bf85a81cca25af2547355ad8950c40118567833`. Supabase menggunakan imej rasmi `public.ecr.aws/supabase/*` untuk PostgreSQL, Auth, REST, Realtime, Storage dan Kong. Compose mengikat port terbitan pada `127.0.0.1`.

Selepas import pertama Supabase, jangka 41 jadual `qm_*` daripada salinan skema tiket ini dan 0 baris dalam jadual berkenaan. Selepas arahan `Benih`, jangka dua kelas, dua kuiz dan satu aktiviti. Arahan `Semak` juga masuk ke Moodle bagi setiap akaun dan memeriksa akses ke profil.

## 2. Muat migrasi tempatan mengikut urutan

Pada cawangan asas, data ujian menggunakan tajuk `TEST-T01`, `TEST-T02` dan `TEST-PF1` sebagai label. Selepas migrasi D, skrip benih turut mengisi lajur `topic_code`. Salinan skema PostgreSQL ini mendahului jadual larian solo. Untuk memasang A, D dan B, ambil fail SQL yang telah disemak daripada cawangan integrasi atau yang dieksport daripada objek Git tempatan. Simpan semuanya dalam folder migrasi di luar repo. Anggap contoh di bawah mempunyai kelima-lima fail.

```powershell
$laluanMigrasi = Join-Path $env:LOCALAPPDATA 'Kuizen-LTI-I1/migrasi'
$failMigrasi = @(
    '0077_lumba_solo.sql'
    '0083_mod_ujian_solo.sql'
    '0087_lti_platform.sql'
    '0088_kod_topik.sql'
    '0089_lti_oidc.sql'
) | ForEach-Object { Join-Path $laluanMigrasi $_ }
.\docs\lti\kuizen-lti.ps1 -Tindakan Mula -Komponen Supabase -MigrasiLti $failMigrasi
.\docs\lti\kuizen-lti.ps1 -Tindakan Benih
```

`0077` menyediakan `qm_solo_runs` dan `0083` menambah `test_mode` untuk `0088`. Skrip mengisih nama fail, merekod setiap migrasi berjaya dan mengundur transaksi migrasi jika ada ralat. Untuk salinan skema ini, guna senarai yang sama selepas set semula. Tambah migrasi LTI yang telah disemak kemudian melalui parameter yang sama apabila tersedia.

## 3. Mula Kuizen dalam mod pembangunan

1. Jalankan `npm ci` dari akar worktree. Cipta `.env.local` sendiri dengan nilai tempatan. Ambil dua nilai Supabase daripada `%LOCALAPPDATA%\Kuizen-LTI-I1\sb\supabase-ujian.vars`. Simpan kandungan PEM persendirian ujian sebagai nilai berbilang baris berpetik atau dengan `\n` bagi setiap baris, mengikut format A. Fail PEM ada dalam folder `kunci`. Kekalkan nilai ini di laptop dan biarkan tetapan SMTP serta penyedia e-mel kosong. Salinan skema tiket mendahului baris gilir sijil dan perancang susulan, jadi kedua-dua pekerja latar Kuizen boleh melaporkan objek yang tiada ketika halaman utama sudah tersedia.

```dotenv
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:55431
NEXT_PUBLIC_SUPABASE_ANON_KEY=<nilai tempatan>
SUPABASE_SERVICE_ROLE_KEY=<nilai tempatan>
LTI_ALLOW_LOCAL_HTTP=1
LTI_TOOL_BASE_URL=http://localhost:13000
LTI_PRIVATE_KEY_KID=kuizen-lti-i1
LTI_PRIVATE_KEY_PEM=<PEM ujian>
LTI_AUTO_PENDING_ISSUERS=http://localhost:18080
NEXT_PUBLIC_SITE_URL=http://localhost:13000
```

2. Dalam PowerShell, jalankan Kuizen dalam mod pembangunan.

```powershell
$env:NODE_ENV = 'development'
npm run dev -- --hostname 127.0.0.1 --port 13000
```

3. Uji laluan daripada bekas Moodle. Docker Desktop menyediakan `host.docker.internal` sebagai alamat hos Windows.

```powershell
docker --context desktop-linux exec kuizen-lti-i1-moodle-web-1 curl --fail --max-time 15 http://host.docker.internal:13000/
```

## 4. Akaun dan alat luar Moodle

Buka `http://localhost:18080`. Akaun Moodle ialah `admin`, `pendidik`, `peserta1` dan `peserta2`. Kata laluan contoh setempat bagi keempat-empat ialah `Kuizen-Ujian-2026!`. Pendidik dan peserta telah didaftarkan dalam kursus `KZ-LTI-I1`. Gunakan alamat `pendidik@kuizen.invalid`, `peserta1@kuizen.invalid` dan `peserta2@kuizen.invalid` untuk log masuk ke Kuizen selepas mengisi data ujian. Kata laluan ujian sama. Kelas Kuizen ialah **Latihan ujian** dan **MC ujian**. Kod `TEST-PF1` menyediakan aktiviti asas untuk diuji apabila aliran portfolio individu tersedia.

Selepas kod A dan B berada dalam salinan Kuizen yang dijalankan, masuk ke Moodle sebagai admin. Pilih **Site administration > Plugins > External tool > Manage tools**, kemudian **Configure a tool manually**. Tetapkan **LTI version** kepada **LTI 1.3**, **Public key type** kepada **Keyset URL** dan pilih **New window**.

| Medan | Nilai |
| --- | --- |
| Tool name | `Kuizen LTI ujian` |
| Tool URL | `http://localhost:13000/lti/launch` |
| Initiate login URL | `http://localhost:13000/lti/login` |
| Public keyset | `http://host.docker.internal:13000/lti/jwks` |
| Redirection URI(s) | `http://localhost:13000/lti/launch` dan `http://localhost:13000/lti/deeplink`, satu setiap baris |

Moodle menghantar borang pelancaran melalui pelayar Windows, jadi URL borang dan pengalihan menggunakan `localhost`. Moodle mengambil set kunci melalui bekas Docker, jadi URL set kunci menggunakan `host.docker.internal`. Jika Moodle menyekat port 13000 semasa mendapatkan set kunci, tambah 13000 pada **Allowed cURL ports** dalam tetapan **HTTP security** bagi Moodle ujian ini sahaja. Kekalkan sekatan hos yang lain.

Simpan alat. Daripada **Tool configuration details**, salin **Platform ID** (`http://localhost:18080`), **Client ID**, **Deployment ID**, URL pengesahan, URL token dan URL set kunci platform. Dalam pentadbiran Kuizen, daftar dan aktifkan platform ujian menggunakan nilai tersebut. Jika UI pentadbir LTI belum tersedia pada gelombang itu, gunakan pangkalan data Supabase setempat sahaja dan isikan `public.lti_platforms` dengan `issuer`, `client_id`, `deployment_ids` (tatasusunan), `auth_login_url`, `auth_token_url`, `jwks_url` dan `status` bernilai `aktif`. Moodle lazimnya memaparkan `/mod/lti/auth.php`, `/mod/lti/token.php` dan `/mod/lti/certs.php` pada asal Moodle.

Tambah aktiviti **External tool** di kursus ujian dan pilih alat tersebut. Masuk sebagai peserta, buka aktiviti, dan semak permintaan pelayar ke `/lti/login`. Sebelum B disepadukan ke salinan Kuizen aktif, rekod semakan ini sebagai **belum disahkan**.

## 5. Henti atau set semula

Hentikan Kuizen dengan Ctrl+C dalam terminalnya. Untuk hentikan kedua-dua projek Docker dan simpan data, jalankan arahan pertama. Arahan kedua memadam jilid ujian kedua-dua projek, membina semula Moodle dan memuat skema kosong Supabase. Ulang `Benih` selepas set semula. Tambah `-Komponen Moodle` atau `-Komponen Supabase` untuk mengendalikan satu projek. Jika migrasi LTI diperlukan, bekalkan `-MigrasiLti $failMigrasi` ketika set semula.

```powershell
.\docs\lti\kuizen-lti.ps1 -Tindakan Henti
.\docs\lti\kuizen-lti.ps1 -Tindakan SetSemula -SahkanSetSemula
```
