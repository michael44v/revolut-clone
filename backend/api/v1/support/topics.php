<?php
require_once __DIR__ . '/../../../config/cors.php';
handle_cors();
require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/auth.php';
require_once __DIR__ . '/../../../includes/support_catalog.php';

require_authenticated_user();

$topics = [];
foreach (support_topics() as $id => $topic) {
    $topics[] = [
        'id' => $id,
        'label' => $topic['label'],
        'description' => $topic['description'],
    ];
}

json_success('Support topics', ['topics' => $topics]);
