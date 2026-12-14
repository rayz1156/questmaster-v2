<?php
// Semua pengguna dan kursus dalam fail ini ialah lekapan ujian setempat.
define('CLI_SCRIPT', true);
require '/var/www/html/config.php';
require_once($CFG->dirroot . '/course/lib.php');
require_once($CFG->dirroot . '/user/lib.php');

$course = $DB->get_record('course', ['shortname' => 'KZ-LTI-I1']);
if (!$course) {
    $course = create_course((object) [
        'category' => 1,
        'fullname' => 'Kursus ujian Kuizen',
        'shortname' => 'KZ-LTI-I1',
        'format' => 'topics',
    ]);
}
$manual = enrol_get_plugin('manual');
$instances = array_filter(enrol_get_instances($course->id, true), static function ($instance) {
    return $instance->enrol === 'manual';
});
if (!$instances) {
    throw new RuntimeException('Pendaftaran manual tidak aktif.');
}
$instance = reset($instances);
// Penjejakan siap diperlukan untuk semakan lulus 70 peratus.
$DB->set_field('course', 'enablecompletion', 1, ['id' => $course->id]);
rebuild_course_cache($course->id, true);
// baharu1 hingga baharu3 sengaja tiada akaun Kuizen (kes 2, 4 dan 9).
foreach (['pendidik' => 'editingteacher', 'peserta1' => 'student', 'peserta2' => 'student',
          'baharu1' => 'student', 'baharu2' => 'student', 'baharu3' => 'student'] as $name => $role) {
    $user = $DB->get_record('user', ['username' => $name, 'mnethostid' => $CFG->mnet_localhost_id]);
    if (!$user) {
        $id = user_create_user((object) [
            'username' => $name,
            'password' => 'Kuizen-Ujian-2026!',
            'firstname' => ucfirst($name),
            'lastname' => 'Ujian',
            'email' => $name . '@kuizen.invalid',
            'auth' => 'manual',
            'confirmed' => 1,
            'mnethostid' => $CFG->mnet_localhost_id,
        ]);
    } else {
        $id = $user->id;
    }
    $roleid = $DB->get_field('role', 'id', ['shortname' => $role], MUST_EXIST);
    $manual->enrol_user($instance, $id, $roleid);
}
echo "Moodle {$CFG->release} | satu kursus, seorang pendidik, lima peserta\n";
