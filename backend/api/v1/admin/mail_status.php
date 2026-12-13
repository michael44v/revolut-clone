<?php
/**
 * GET /api/v1/admin/mail/status
 *
 * Shows the mail settings the server really uses and tries the SMTP login,
 * without sending a message. The password is never returned. The `imap`
 * section reports whether the admin mailbox can be read for the inbox.
 */
require_once __DIR__ . '/../../../config/cors.php';
handle_cors();

require_once __DIR__ . '/../../../includes/auth.php';
require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/mailer.php';

require_admin_user();

$result = app_mail_smtp_check();
$result['env'] = app_mail_env_diagnostics();
$result['imap'] = app_imap_status(app_imap_config());

json_success('Mail settings', $result);
