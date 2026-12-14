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
```

Kemudian muat migrasi (seksyen 2) **sebelum** `Benih`, kerana data ujian memerlukan lajur mod Solo dan portfolio individu.

Moodle menggunakan imej `moodlehq/moodle-php-apache:8.3` dan `postgres:16.14`. Skrip menyemak SHA-256 arkib Moodle pada komit `9bf85a81cca25af2547355ad8950c40118567833`. Supabase menggunakan imej rasmi `public.ecr.aws/supabase/*` untuk PostgreSQL, Auth, REST, Realtime, Storage dan Kong. Compose mengikat port terbitan pada `127.0.0.1`.

Selepas import pertama Supabase, jangka 41 jadual `qm_*` daripada salinan skema tiket ini dan 0 baris dalam jadual berkenaan. Selepas arahan `Benih` (seksyen 2), jangka dua kelas, tiga kuiz dan satu aktiviti. Arahan `Semak` juga masuk ke Moodle bagi setiap akaun dan memeriksa akses ke profil.

## 2. Muat migrasi tempatan mengikut urutan

Salinan skema PostgreSQL ini mendahului banyak migrasi. Ujian KZ-LTI-I2 memuat semua fail migrasi LTI dan terdahulu (dahulu `0040` hingga `0097`, 58 fail; nombor LTI kini `0092` hingga `0105`) mengikut susunan nama, ke Supabase Docker **tempatan** sahaja. Subset yang lebih kecil tidak diuji. Parameter `-MigrasiLti` dalam `kuizen-lti.ps1` hanya menerima `0077`, `0083` dan `0087` ke atas, jadi gunakan gelung Git Bash berikut dari akar worktree. Docker CLI mesti ada dalam `PATH`.

```bash
DB=kuizen-lti-i1-supabase-db-1
P() { docker --context desktop-linux exec -i $DB psql -X -q -U supabase_admin -d postgres -v ON_ERROR_STOP=1 "$@"; }
for f in supabase/migrations/00[4-9]*.sql supabase/migrations/01*.sql; do
  n=$(basename "$f")
  case "$n" in *_undur.sql) continue;; esac  # skrip undur, jangan muat
  [ "$(P -Atc "SELECT EXISTS(SELECT FROM kz_lti_i1.migrations WHERE name='$n')")" = t ] && continue
  { cat "$f"; printf "\nINSERT INTO kz_lti_i1.migrations VALUES ('%s');\n" "$n"; } | P --single-transaction -f - || break
  echo "OK $n"
done
P -Atc "NOTIFY pgrst, 'reload schema'"
```

Kemudian isi data ujian dan semak. `Benih` kedua mengesahkan ia boleh diulang.

```powershell
.\docs\lti\kuizen-lti.ps1 -Tindakan Benih
.\docs\lti\kuizen-lti.ps1 -Tindakan Benih
.\docs\lti\kuizen-lti.ps1 -Tindakan Semak
```

Migrasi LTI bernombor `0092` hingga `0105` (lihat `serahan-cto.md` seksyen 6). Gelung di atas belum dijalankan semula selepas penomboran semula. DB tempatan lama merekod nama fail lama, jadi set semula DB itu dahulu sebelum menjalankan gelung.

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

Buka `http://localhost:18080`. Akaun Moodle ialah `admin`, `pendidik`, `peserta1`, `peserta2`, `baharu1`, `baharu2` dan `baharu3`. Kata laluan contoh setempat bagi semuanya ialah `Kuizen-Ujian-2026!`. Pendidik dan peserta didaftarkan dalam kursus `KZ-LTI-I1`, dengan completion dihidupkan. Di Kuizen, gunakan `admin@kuizen.invalid` (admin), `pendidik@kuizen.invalid`, `peserta1@kuizen.invalid` dan `peserta2@kuizen.invalid` dengan kata laluan yang sama. Akaun `baharu1` hingga `baharu3` sengaja tiada di Kuizen. Kelas Kuizen ialah **Latihan ujian** dan **MC ujian**.

| Kod topik | Kelas | Aktiviti | Kod Solo |
| --- | --- | --- | --- |
| `TEST-T01` | Latihan ujian | Kuiz 10 soalan | `TESTA2` |
| `TEST-T01` | MC ujian | Kuiz 10 soalan | `TESTB2` |
| `TEST-T02` | Latihan ujian | Kuiz 10 soalan | `TESTC2` |
| `TEST-PF1` | MC ujian | Portfolio individu | |

Jawapan betul setiap soalan ujian ialah **A**.

Masuk ke Moodle sebagai admin. Pilih **Site administration > Plugins > External tool > Manage tools**, kemudian **Configure a tool manually**.

| Medan | Nilai |
| --- | --- |
| Tool name | `Kuizen LTI ujian` |
| Tool URL | `http://localhost:13000/lti/launch` |
| LTI version | LTI 1.3 |
| Public key type | Keyset URL |
| Public keyset | `http://host.docker.internal:13000/lti/jwks` |
| Initiate login URL | `http://localhost:13000/lti/login` |
| Redirection URI(s) | `http://localhost:13000/lti/launch` dan `http://localhost:13000/lti/deeplink`, satu setiap baris |
| Tool configuration usage | Show in activity chooser and as a preconfigured tool |
| Default launch container | New window |
| Supports Deep Linking | Ya |
| Content Selection URL | `http://localhost:13000/lti/deeplink` |
| Assignment and Grade Services | Use this service for grade sync and column management |
| Names and Role Provisioning | Hidup |
| Share launcher's name / email | Always (lalai Moodle untuk e-mel mungkin Never) |
| Accept grades from the tool | Always |

Moodle menghantar borang pelancaran melalui pelayar Windows, jadi URL borang menggunakan `localhost`. Set kunci diambil oleh bekas Docker, jadi URLnya menggunakan `host.docker.internal`. Sekatan cURL Moodle menghalang ini secara lalai. Dalam **HTTP security** Moodle ujian ini sahaja:

1. Tambah `13000` pada **cURL allowed ports list**.
2. Pada **cURL blocked hosts list**, julat `192.168.0.0/16` meliputi `host.docker.internal` (pada laptop ujian `192.168.65.254`). Ganti julat itu dengan subjulat yang mengecualikan alamat tersebut. Kekalkan sekatan lain.

Selepas ujian, pulihkan kedua-dua senarai kepada lalai Moodle (port `443` dan `80`; `192.168.0.0/16` sebagai satu julat). Ulang dua langkah di atas sebelum ujian seterusnya.

Simpan alat. Daripada **Tool configuration details**, salin **Platform ID** (`http://localhost:18080`), **Client ID**, **Deployment ID** dan tiga URL platform (`/mod/lti/auth.php`, `/mod/lti/token.php`, `/mod/lti/certs.php`). Di Kuizen, masuk sebagai `admin@kuizen.invalid`, buka `/admin/lti` > **Add platform**, simpan, kemudian **Edit** > **Approve** sehingga **Active**.

Aliran pendidik:

1. Dalam kursus, tambah aktiviti daripada alat `Kuizen LTI ujian` dan klik **Select content**. Aktiviti External tool tanpa alat berkonfigurasi ditolak oleh Moodle 4.5.
2. Kali pertama, `pendidik` melihat mesej perlu kelulusan. Luluskan di `/admin/lti` > **Pending matches**, pautkan kursus kepada **MC ujian** di bahagian **Courses**, kemudian cuba semula.
3. Pilih kod topik. Tetapkan **Grade to pass** 70, **Completion tracking** berdasarkan syarat, dan **Require passing grade**.

## 4a. Skrip hujung ke hujung

`scripts/e2e-lti-tempatan.mjs` menjalankan pelancaran, kuiz dan portfolio melalui HTTP tempatan sahaja. Ia hanya memerlukan Node, membaca anon key tempatan daripada `supabase-ujian.vars` dan tidak mencetak token. Senarai arahan ada di kepala fail. Contoh, dengan `cmid` ialah nombor `id` dalam URL aktiviti Moodle:

```bash
node scripts/e2e-lti-tempatan.mjs lancar baharu1 2 TESTB2 8
node scripts/e2e-lti-tempatan.mjs portfolio-nilai 75
```

## 5. Henti atau set semula

Hentikan Kuizen dengan Ctrl+C dalam terminalnya. Untuk hentikan kedua-dua projek Docker dan simpan data, jalankan arahan pertama. Arahan kedua memadam jilid ujian kedua-dua projek, membina semula Moodle dan memuat skema kosong Supabase. Selepas set semula, muat migrasi (seksyen 2) dan ulang `Benih`. Tambah `-Komponen Moodle` atau `-Komponen Supabase` untuk mengendalikan satu projek.

```powershell
.\docs\lti\kuizen-lti.ps1 -Tindakan Henti
.\docs\lti\kuizen-lti.ps1 -Tindakan SetSemula -SahkanSetSemula
```
