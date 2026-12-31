# Alat MCP Kuizen

Pelayan MCP berada di `https://kuizen.fun/api/mcp` (OAuth 2.1). Alat yang
tersedia bergantung pada peranan pengguna: `ALL` = admin, educator dan
participant; `STAFF` = admin dan educator sahaja. Alat bertanda `write: true`
memerlukan skop `kuizen:write` pada token.

Semua tulisan memanggil route API aplikasi sendiri sebagai pengguna, jadi
semakan pemilikan, peranan dan had pelan dijalankan oleh route dan pangkalan
data, bukan disalin ke dalam alat. Ralat (contohnya had pelan percuma) datang
daripada route itu sendiri.

## Umum

| Alat | Peranan | Kegunaan |
|---|---|---|
| whoami | ALL | Identiti, peranan, skop. Panggil dahulu jika tidak pasti. |
| search | ALL | Cari kelas, hunt dan board mengikut teks. |
| fetch | ALL | Ambil satu rekod penuh menggunakan id berprefiks. |

## Kelas, hunt dan challenge

| Alat | Peranan | Kegunaan |
|---|---|---|
| list_classes | ALL | Senarai kelas yang boleh dilihat pengguna. |
| get_class | ALL | Satu kelas dengan kiraan hunt, board, educator, ahli. |
| create_class | STAFF, tulis | Cipta kelas beserta board. |
| list_hunts | ALL | Senarai hunt dalam kelas. |
| create_hunt | STAFF, tulis | Cipta hunt. |
| update_hunt | STAFF, tulis | Kemas kini medan hunt. |
| list_challenges | ALL | Soalan dalam hunt; kunci jawapan untuk staf sahaja. |
| create_challenge | STAFF, tulis | Tambah challenge. |
| list_submissions | ALL | Penghantaran, boleh ditapis. |
| get_submission | ALL | Satu penghantaran penuh. |
| review_submission | STAFF, tulis | Tetapkan status penghantaran. |
| class_progress_report | STAFF | Ringkasan agregat kelas. |
| list_members | STAFF | Peserta kelas. |

## Board pembelajaran

| Alat | Peranan | Kegunaan |
|---|---|---|
| list_boards | ALL | Board dalam kelas. |
| get_board | ALL | Lajur dan kad, mengikut kedudukan. |
| create_board_card | ALL, tulis | Kad baharu; position dikira oleh route. |
| update_board_card | ALL, tulis | Kemas kini kad (body snake_case). |
| update_board | STAFF, tulis | Tajuk, penerangan, terbitan board. |
| create_board_column | STAFF, tulis | Lajur baharu. |
| upload_board_file | ALL, tulis | source_url atau content_base64 (had 16 KB). |
| create_upload_ticket | ALL, tulis | URL PUT bertandatangan untuk fail komputer. |
| finalize_upload | ALL, tulis | Sahkan fail sampai, dapat file_code. |

## Live Quiz (Kuiz Langsung)

Semua alat Live Quiz adalah untuk educator dan admin (STAFF). Kuiz boleh
peribadi (tanpa class_id) atau dikongsi dengan kelas.

### Baca (tiada tulisan)

| Alat | Kegunaan |
|---|---|
| list_live_quizzes | Senarai kuiz yang boleh dihoskan pengguna, dengan bilangan soalan. Tanpa limit semua kuiz dipulangkan; tapis dengan class_id atau query, atau baca berperingkat dengan limit dan offset (total, next_offset). |
| get_live_quiz | Satu kuiz dengan semua soalan, pilihan dan kunci jawapan. |
| get_live_session | Keadaan penuh sesi dari sudut hos: status, kod, pautan sertai, pautan QR, pemain, soalan semasa, taburan jawapan. |
| get_live_leaderboard | Kedudukan dan markah sesi (semasa atau selesai), semua pemain. Untuk pecahan soalan, guna get_live_session_results. |

### Tulis

| Alat | Kegunaan | Nota |
|---|---|---|
| create_live_quiz | Cipta kuiz. | class_id pilihan; streak_bonus pilihan (lalai true). |
| add_live_questions | Tambah satu atau banyak soalan. | options [{key,text}] atau option_texts; points 1..10000, time_limit_sec 5..300; semua disahkan dahulu, satu gagal bermakna tiada yang ditambah; maksimum 100 setiap panggilan. |
| import_live_questions | Import CSV atau Aiken daripada teks. | mode preview (tiada tulisan) dan mode commit; CSV semua-atau-tiada, Aiken melangkau blok rosak; had 500 KB. |
| update_live_question | Kemas kini medan soalan. | Hanya medan yang diberi. |
| delete_live_question | Padam soalan. | WAJIB confirm: true. |
| start_live_session | Cipta sesi dalam lobi. | Kuiz perlu sekurang-kurangnya satu soalan; pulangkan kod, pautan sertai dan pautan QR. |
| control_live_session | Kawal sesi. | action: start, next, reveal, end, reset; end dan reset WAJIB confirm: true (reset memadam semua jawapan sesi). |

Aliran biasa satu sesi dari Claude:

1. `create_live_quiz` atau gunakan kuiz sedia ada daripada `list_live_quizzes`.
2. `add_live_questions` atau `import_live_questions` (preview dahulu, kemudian commit).
3. `start_live_session` untuk dapat kod dan QR; kongsikan pautan kepada pemain.
4. `control_live_session` dengan action `start`, kemudian `reveal` dan `next`
   untuk setiap soalan; pantau dengan `get_live_session` dan
   `get_live_leaderboard`.
5. `control_live_session` dengan action `end` dan `confirm: true` untuk tamat.

Had pelan dikuatkuasakan oleh pangkalan data: had kuiz milikan (pencetus pada
`qm_live_quizzes`) dan had pemain sesi (`max_live_players`, dipetik pada masa
sesi dicipta). Ralat daripada had itu dihantar balik seperti sedia ada.

## Laporan dan markah

Semua alat laporan adalah baca sahaja dan untuk educator dan admin (STAFF).
Setiap alat memanggil route API aplikasi sebagai pengguna, jadi semakan
pemilik kelas, pendidik yang sudah menerima jemputan dan admin aktif
dijalankan oleh route. Tiada emel pelajar dalam hasil. Tanpa limit,
semua rekod dipulangkan; `truncated: true` hanya bila limit yang diminta
meninggalkan baki.

| Alat | Peranan | Kegunaan |
|---|---|---|
| list_live_sessions | STAFF | Senarai sesi Live Quiz lepas dan semasa bagi kuiz yang pengguna urus, terbaru dahulu. Penapis class_id, quiz_id, status; tanpa limit semua sesi dipulangkan; limit dan offset pilihan (total, next_offset). Cara menemui session_id sesi lepas. |
| get_live_session_results | STAFF | Keputusan penuh satu sesi: SEMUA pemain dengan kedudukan seri, pecahan setiap soalan (correct_label, pilihan salah paling kerap) dan ringkasan. Sesi belum tamat dibenarkan; periksa status. |
| get_class_scores | STAFF | Markah terkumpul kelas: pelajar (rank, task, live, adjustment, total, live_sessions) dan pasukan. sort total/task/live/name; tanpa limit semua pelajar dipulangkan; limit dan offset pilihan (total, next_offset). |
| get_student_scores | STAFF | Markah terperinci seorang peserta: jumlah, kedudukan, aktiviti, sesi Live Quiz dan pelarasan (laluan V2-013). |
| get_hunt_results | STAFF | Keputusan satu aktiviti: hantaran setiap cabaran mengikut status dan markah setiap ahli kelas (tiada hantaran = 0). |
| get_class_insights | STAFF | Insights kelas (V2-014): sections subset daripada pulse, attention, distribution, hard_questions, hard_challenges, progress, teams; kosong bermakna semua. |
| export_class_insights_csv | STAFF | Eksport Insights sebagai teks CSV (sections wajib: students, attention, questions, challenges, teams, trend, all). Pulangkan filename dan csv penuh. |
| get_class_engagement | STAFF | Ringkasan penglibatan satu kelas (class_id pilihan). |

## Penilaian rakan (peer review)

Semua alat penilaian rakan adalah untuk educator dan admin (STAFF) dan perlu
class_id serta round_id. Semua tulisan melalui route
`/api/classes/[id]/peer-rounds/**`, jadi semakan pendidik kelas dijalankan
oleh route. Had enam pusingan dan sekatan pelan dikuatkuasakan oleh
pangkalan data; ralatnya dihantar balik seperti sedia ada.

| Alat | Peranan | Kegunaan |
|---|---|---|
| list_peer_rounds | STAFF | Senarai pusingan satu kelas: nama, jenis, minggu, tarikh buka/tutup, tarikh pengiraan. |
| create_peer_round | STAFF, tulis | Cipta pusingan formatif: name, opens_at, closes_at, week pilihan 1..52. |
| update_peer_round | STAFF, tulis | Sunting nama, minggu atau tarikh; hanya medan yang diberi. |
| compute_peer_round | STAFF, tulis | Jalankan pengiraan keputusan (RPC qm_peer_compute); pulangkan written. |
| get_peer_results | STAFF | Keputusan pelajar, justifikasi tanpa nama penilai, senarai belum menghantar. |
| delete_peer_round | STAFF, tulis | Padam pusingan; gagal 409 jika sudah ada penilaian. WAJIB confirm: true. |

Keprivasian terpelihara: nama penilai tidak pernah keluar daripada sistem
(ralat ialah reka bentuk laluan results, bukan tapisan alat).

## Jemputan pendidik

| Alat | Peranan | Kegunaan |
|---|---|---|
| invite_educator | STAFF, tulis | Jemput pendidik (co-educator) ke kelas melalui emel. Pemilik kelas sahaja. send_email: true menghantar emel jemputan; jika emel gagal, jemputan tetap wujud dan ralat dilaporkan dalam email_error. |

Senarai, hantar semula atau batal jemputan pendidik tiada laluannya di
aplikasi, jadi tidak disokong oleh alat MCP. Google Form tiada ciri di
platform, jadi tiada alatnya.

## Status kelas

- `set_class_status` (educator, admin): `class_id`, `status` = `active` | `ended` | `archived`, `confirm: true` untuk ended dan archived. ended menyekat hantaran dan penyertaan baharu; archived turut menyembunyikan kelas daripada `list_classes`.
- `list_classes` dan `get_class` kini memulangkan medan `status` terbitan.
- `update_class` (educator, admin): `class_id` dan sekurang-kurangnya satu daripada `name`, `description` (rentetan kosong mengosongkan), `color` (#RRGGBB).

## Sijil

| Alat | Peranan | Kegunaan |
|---|---|---|
| create_certificate_template | STAFF, tulis | Cipta templat sijil kelas. criteria.type: all_members, hunt_completed (perlu hunt_id), min_score (min_score, pilihan hunt_id) atau live_attended (perlu quiz_id). layout pilihan (mod full_background): kedudukan name, qr, code sebagai pecahan halaman. |
| update_certificate_template | STAFF, tulis | Kemas kini templat: title, criteria, layout, fields (medan isian: course, date_start, date_end, location, signer_name, signer_title; mengantikan objek lama), atau buang latar/logo/tandatangan (clear_background, clear_logo, clear_signature). |
| create_certificate_asset_ticket | STAFF, tulis | URL PUT bertandatangan untuk muat naik latar/logo PNG/JPEG sehingga 8 MB atau tandatangan sehingga 1 MB. Fail dihantar dengan curl -X PUT --upload-file <fail> -H "Content-Type: ..." "<upload_url>"; tiada bait melalui model. |
| finalize_certificate_asset | STAFF, tulis | Sahkan muat naik aset (latar, logo, tandatangan): tandatangan bait disemak, templat dikemas kini, objek lama dipadam. |
| preview_certificate | STAFF, tulis | PDF contoh dengan nama contoh; pulangkan URL bertandatangan sah 10 minit. Tidak mencipta sijil sah. |
| list_certificate_templates | STAFF, baca | Senarai templat kelas: id, tajuk, kriteria, layout, medan isian (fields), ada latar/logo/tandatangan, dikemas kini. |
| list_certificate_library | STAFF, baca | Pustaka templat sijil pemanggil: galeri Kuizen diterbitkan (gallery) dan Templat saya (mine), dengan preview_url latar 10 minit dan locked (galeri bukan free_tier berkunci untuk pelan percuma). |
| use_certificate_template | STAFF, tulis | Cipta templat kelas daripada item pustaka: library_id, class_id, title pilihan, criteria pilihan (lalai all_members). Latar/logo dirujuk tanpa salinan fail. Galeri bukan free_tier memerlukan pelan kelas berbayar (402). |
| copy_certificate_template | STAFF, tulis | Salin templat sijil ke kelas lain yang pemanggil juga pendidiknya: class_id, template_id, target_class_id. Kriteria ditetapkan semula all_members; background_removed: true bermakna latar dibuang pencetus pelan kelas sasaran. |
| save_certificate_to_library | STAFF, tulis | Simpan templat kelas ke Templat saya: class_id, template_id, title pilihan. Objek latar/logo disalin ke ruang nama peribadi; pelan pemanggil berbayar (402), had 50 item (409). |
| update_certificate_library_item | STAFF, tulis | Kemas kini item Templat saya: library_id, title pilihan, layout pilihan (termasuk kedudukan course, details, signer, signature; dinormalkan oleh route). Sekurang-kurangnya satu medan diperlukan. |
| issue_certificates | STAFF, tulis | Tanpa confirm: pratonton kelayakan (nama, layak, sebab, sudah dikeluarkan). Dengan confirm: true: keluarkan sijil sebenar kepada participant_ids yang diberi, atau semua yang layak jika tiada senarai. Fungsi pelayan yang sama dengan laluan API. |
| list_certificates | STAFF, baca | Senarai sijil kelas: kod, nama, program, tarikh, status, sebab pembatalan dan emailed_at. |
| revoke_certificate | STAFF, tulis | Batalkan sijil dengan sebab (wajib). Halaman awam /sijil/<kod> menunjukkan Dibatalkan. |

Aliran sijil latar reka bentuk penuh (PNG Canva yang sudah mengandungi
tajuk dan tandatangan): cipta templat dengan layout mode full_background,
dapatkan tiket dengan create_certificate_asset_ticket, hantar fail dengan
curl -X PUT --upload-file ke upload_url, sahkan dengan
finalize_certificate_asset, kemudian tetapkan kedudukan nama dengan
update_certificate_template dan semak hasilnya dengan preview_certificate.
Muat naik melalui UI pendidik turut disokong (bucket certificate-assets).
Latarnya hanya untuk pelan Pro/Institusi (pencetus 0042). Emel pukal sijil
kini juga melalui alat email_certificates (Pro/Institusi).

## Alat tambahan (src/lib/mcp/tambahan-tools.ts)

Alat bertanda **confirm** menolak panggilan tanpa `confirm: true` sebelum
sebarang tulisan. Sumber: route bila ada, kalau tidak RPC `qm_*` yang
dipanggil pelayar, dan tulisan jadual terus hanya bila aplikasi sendiri
berbuat demikian dari `src/lib/data.ts`. Ujian: `npx tsx scripts/selftest-mcp-tambahan.ts`.

| Alat | Peranan | Kegunaan |
|---|---|---|
| delete_class | STAFF, tulis, confirm | Padam kelas kekal (RLS: pemilik atau admin). |
| duplicate_class | STAFF, tulis | Salin kelas: aktiviti, board, peserta, pendidik; as_template, as_draft. |
| pin_class | ALL, tulis | Sematkan atau tanggalkan sematan kelas. |
| remove_member | STAFF, tulis, confirm | Keluarkan peserta daripada kelas. |
| export_members | STAFF | Peserta dengan pecahan markah (task, live, pelarasan, jumlah). |
| get_member_scores | ALL | Markah terperinci seorang peserta. |
| list_class_educators | STAFF | Pemilik dan pendidik bersama kelas. |
| list_educator_invites, revoke_educator_invite | STAFF | Senarai dan batal jemputan pendidik bersama. |
| remove_class_educator, transfer_class_ownership, leave_class_as_educator | STAFF, tulis, confirm | Urus pendidik bersama dan pemilikan. |
| list_my_educator_invites, accept_educator_invite | STAFF | Jemputan untuk emel saya, terima dengan kod. |
| create_team | STAFF, tulis | Cipta satu atau beberapa pasukan (count, prefix, max_members). |
| update_team | STAFF, tulis | Nama dan max_members pasukan. |
| delete_team | STAFF, tulis, confirm | Padam pasukan. |
| get_team_csv_template | STAFF | Templat CSV untuk import_teams_csv. |
| list_score_adjustments | STAFF | Pelarasan markah pasukan (hunt_id) atau pelajar (class_id). |
| adjust_team_score, adjust_student_score | STAFF, tulis | Tambah/tolak mata manual; created_by sentiasa pengguna sesi. |
| delete_score_adjustment | STAFF, tulis, confirm | Padam satu pelarasan. |
| list_quest_completions, mark_quest_completed | STAFF | Quest selesai pasukan; tanda memberi mata aktiviti dan diundur jika gagal. |
| unmark_quest_completed | STAFF, tulis, confirm | Batal tanda dan tarik balik mata. |
| delete_hunt | STAFF, tulis, confirm | Padam aktiviti. |
| list_outcomes, create_outcome, update_outcome | STAFF | Hasil pembelajaran (CLO) kelas. |
| delete_outcome | STAFF, tulis, confirm | Padam hasil pembelajaran. |
| list_outcome_tags, tag_challenge_outcome, untag_challenge_outcome | STAFF | Kaitan cabaran dengan hasil pembelajaran (weight). |
| delete_board_card, delete_board_column | STAFF, tulis, confirm | Padam kad atau kolum (bersama kadnya). |
| move_board_card, move_board_column | STAFF, tulis | up, down, top, bottom, atau to (kolum dan kedudukan). |
| update_board_column | STAFF, tulis | Tajuk kolum. |
| add_qr_card | STAFF, tulis | Kad kod QR bagi URL. |
| import_board | STAFF, tulis | Salin board kelas lain; mode replace perlu confirm. |
| ai_thumbnail_card, ai_thumbnail_all | STAFF, tulis | Thumbnail AI untuk kad. |
| link_preview | ALL | Tajuk dan imej pratonton URL. |
| update_live_quiz | STAFF, tulis | Tajuk, penerangan, streak_bonus. |
| delete_live_quiz | STAFF, tulis, confirm | Padam Live Quiz. |
| import_live_questions_aiken | STAFF, tulis | Import soalan format Aiken, semua atau tiada. |
| set_active_certificate_template | STAFF, tulis | Templat aktif kelas. |
| delete_certificate_template | STAFF, tulis, confirm | Padam templat sijil. |
| regenerate_certificates | STAFF, tulis | Jana semula PDF sijil. |
| email_certificates | STAFF, tulis, confirm | Emel sijil PDF kepada peserta (Pro/Institusi). |
| delete_certificate_library_item | STAFF, tulis, confirm | Padam item Templat saya. |
| get_activity_stats, get_team_stats, get_gamification_stats, get_mastery_stats, get_at_risk_students | STAFF | Analitik kelas seperti halaman Analytics. |
| get_plan_usage | ALL | Pelan dan penggunaan. |
| send_feedback | ALL, tulis | Maklum balas kepada admin (subject, message, type). |
| join_class_by_code | ALL, tulis | Sertai kelas sebagai peserta. |
| leave_class | ALL, tulis, confirm | Keluar kelas sebagai peserta. |
| peer_my_status, get_peer_form | ALL | Status dan borang penilaian rakan. |
| submit_peer_ratings | ALL, tulis, confirm | Hantar penilaian rakan (sekali sahaja). |

Tidak disokong dengan sengaja: tambah/buang ahli pasukan oleh pendidik
(aplikasi tiada aliran itu), muat turun PDF sijil (route membalas redirect
fail, bukan JSON), papan hantaran pasukan dan intro board (aliran muat naik
video dan fail pelayar), alat admin.

## Transkrip Kemahiran AI (KZ-TRK)

- `get_transcript_settings`, `set_transcript_settings`, `tag_challenge_skills` mengurus tetapan dan tag kelas. Tanpa tetapan tersimpan, kelas menggunakan kerangka lalai, ambang 70% dan mod `certificate_only`. Tukar kerangka memerlukan penandaan semula bagi tahap kerangka baharu.
- `preview_transcript` mengira kandungan. `generate_transcripts` menyimpan snapshot dan PDF dalam kelompok sehingga 25 peserta. Hantar `remaining_ids` sebagai `participant_ids` untuk menyambung. `get_transcript` membaca snapshot atau menyenaraikan transkrip kelas.
- `send_transcripts` memaparkan pratonton penerima, sebab dilangkau dan anggaran masa. Hantar hanya selepas `confirm: true`. Pilihan mod ialah `with_certificate`, `separate`, dan `certificate_only`. Guna `get_transcript_delivery_log` untuk menyemak status.
- `list_skill_frameworks` dan `list_course_catalog` membaca kerangka dan katalog. Pentadbir menggunakan `upsert_skill_framework`, `upsert_course_catalog_item` dan `delete_course_catalog_item`. Pemadaman memerlukan `confirm: true`.
- `revoke_transcript_link` dan `reissue_transcript_link` memerlukan `confirm: true`. Perubahan terhad kepada peserta pemilik, pendidik kelas atau pentadbir.

### Transkrip pencapaian selepas T3 (KZ-TRK-T3)

- `set_transcript_settings` dengan `transcript_after_followup: true` menukar kelas kepada Transkrip Pencapaian Kursus (markah Live Quiz dan T3, BM sahaja). Lalai `false`; tiada suis dalam antara muka. Perlu pelan Pro atau Institution.
- Selepas dihidupkan, setiap peserta yang tamat T3 menerima satu transkrip melalui e-mel secara automatik. Peserta yang tamat T3 lebih awal TIDAK dihantar automatik: jalankan `generate_transcripts`, kemudian `send_transcripts` tanpa `confirm`, dan tunjukkan senarai kepada pemilik kelas dahulu.
- Yang berhenti melanggan, menolak, menarik diri, dipadam atau tiada e-mel sebenar dilangkau, pada penghantaran automatik dan manual. `send_transcripts` dengan `participant_ids: "all"` tidak menghantar semula kepada yang sudah menerima.

## Ujian susulan (src/lib/mcp/kajian-tools.ts)

Tiada tetapan dalam antara muka Kuizen; semuanya melalui alat ini.

- `set_followup_test` menghidupkan atau mematikan ujian susulan bagi satu kuiz berkelas. E-mel dihantar automatik pada hari 80, 87 dan 97, dan ujian ditutup pada hari 110. Kuiz kekal boleh digunakan seperti biasa.
- Jika e-mel akan dihantar serta-merta, atau kuiz lain dalam kelas sudah aktif, balasan ialah `needs_confirmation: true` tanpa sebarang perubahan. Panggil semula dengan `confirm: true` selepas pendidik bersetuju.
- `get_followup_status` dan `get_measurement_plan` memaparkan status aktif dan jadual e-mel seterusnya.
- `set_measurement_plan` untuk tetapan terperinci. `set_research_mode` untuk kajian penuh T1, T2, T3. `get_measurement_survey` dan `set_measurement_survey` untuk item tinjauan. `export_measurement_data` untuk CSV.
