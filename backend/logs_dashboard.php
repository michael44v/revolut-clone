<?php
/**
 * Admin HTML dashboard: server request logs from the app.
 * Route: /api/v1/admin/logs  (or /admin/logs)
 */
require_once __DIR__ . '/config/cors.php';
handle_cors();

require_once __DIR__ . '/includes/auth.php';
require_once __DIR__ . '/includes/response.php';
$adminUser = require_admin_user();

$logFile = __DIR__ . '/logs/requests.log';
$entries = [];
if (is_file($logFile)) {
    $lines = file($logFile, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);
    foreach (array_reverse($lines) as $line) {
        $decoded = json_decode($line, true);
        if (is_array($decoded)) {
            $entries[] = $decoded;
        }
    }
}

// Optional filters via query string.
$q = trim((string) ($_GET['q'] ?? ''));
$statusFilter = trim((string) ($_GET['status'] ?? ''));
$filtered = [];
foreach ($entries as $e) {
    if ($q !== '' && stripos(($e['route'] ?? '') . ' ' . ($e['message'] ?? '') . ' ' . ($e['ua'] ?? '') . ' ' . ($e['device'] ?? '') . ' ' . ($e['country'] ?? '') . ' ' . ($e['state'] ?? '') . ' ' . ($e['city'] ?? '') . ' ' . ($e['streetAddress'] ?? '') . ' ' . ($e['ip'] ?? ''), $q) === false) {
        continue;
    }
    if ($statusFilter !== '' && (string) ($e['status'] ?? '') !== $statusFilter) {
        continue;
    }
    $filtered[] = $e;
}
if (($_GET['format'] ?? '') === 'json') {
    header('Content-Type: application/json; charset=UTF-8');
    echo json_encode([
        'success' => true,
        'message' => 'Request logs retrieved',
        'data' => [
            'entries' => array_values($filtered),
            'total' => count($entries),
            'shown' => count($filtered),
        ],
    ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}
?>
<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Request Logs Dashboard</title>
<style>
  :root { --bg:#0f1117; --card:#1a1d27; --border:#2a2e3a; --text:#e6e8ef; --muted:#8b90a0; --primary:#635bff; --success:#16a36a; --danger:#ef4444; --warn:#f59e0b; }
  body.light { --bg:#f5f6fa; --card:#ffffff; --border:#e2e5ec; --text:#1a1d27; --muted:#6b7080; }
  * { box-sizing:border-box; }
  body { margin:0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background:var(--bg); color:var(--text); transition:background .2s,color .2s; }
  .container { max-width:1200px; margin:0 auto; padding:24px; }
  .header { display:flex; justify-content:space-between; align-items:center; margin-bottom:20px; flex-wrap:wrap; gap:12px; }
  h1 { margin:0; font-size:22px; }
  .controls { display:flex; gap:8px; flex-wrap:wrap; align-items:center; }
  input, select { background:var(--card); color:var(--text); border:1px solid var(--border); border-radius:8px; padding:8px 12px; font-size:13px; }
  button { background:var(--primary); color:#fff; border:none; border-radius:8px; padding:8px 14px; font-size:13px; font-weight:600; cursor:pointer; }
  .toggle { background:var(--card); color:var(--text); border:1px solid var(--border); }
  .stats { display:flex; gap:12px; margin-bottom:16px; flex-wrap:wrap; }
  .stat { background:var(--card); border:1px solid var(--border); border-radius:10px; padding:12px 16px; min-width:120px; }
  .stat .label { font-size:11px; color:var(--muted); text-transform:uppercase; letter-spacing:.5px; }
  .stat .val { font-size:20px; font-weight:700; margin-top:4px; }
  table { width:100%; border-collapse:collapse; background:var(--card); border:1px solid var(--border); border-radius:12px; overflow:hidden; }
  th, td { padding:10px 12px; text-align:left; font-size:12px; border-bottom:1px solid var(--border); vertical-align:top; }
  th { background:var(--card); color:var(--muted); font-weight:600; text-transform:uppercase; letter-spacing:.4px; font-size:11px; }
  tr:last-child td { border-bottom:none; }
  .badge { display:inline-block; padding:2px 8px; border-radius:6px; font-size:11px; font-weight:700; }
  .b2 { background:rgba(22,163,106,.15); color:var(--success); }
  .b4 { background:rgba(245,158,11,.15); color:var(--warn); }
  .b5 { background:rgba(239,68,68,.15); color:var(--danger); }
  .msg { color:var(--muted); max-width:320px; word-break:break-word; }
  .loc { color:var(--muted); max-width:260px; word-break:break-word; }
  .dev { max-width:200px; word-break:break-word; }
  .route { font-family:monospace; font-size:12px; }
  .empty { text-align:center; padding:40px; color:var(--muted); }
  .footer { margin-top:16px; color:var(--muted); font-size:11px; }
</style>
</head>
<body>
<div class="container">
  <div class="header">
    <h1>Server Request Logs</h1>
    <div class="controls">
      <form method="get" style="display:flex;gap:8px;flex-wrap:wrap;">
        <input type="text" name="q" value="<?php echo htmlspecialchars($q, ENT_QUOTES); ?>" placeholder="Search route / message / UA">
        <select name="status">
          <option value="">All statuses</option>
          <?php foreach (['200','400','401','404','500'] as $s): ?>
            <option value="<?php echo $s; ?>" <?php echo $statusFilter === $s ? 'selected' : ''; ?>><?php echo $s; ?></option>
          <?php endforeach; ?>
        </select>
        <button type="submit">Filter</button>
      </form>
      <button class="toggle" onclick="toggleTheme()">Toggle Dark/Light</button>
    </div>
  </div>

  <?php
    $total = count($entries);
    $errors = count(array_filter($entries, fn($e) => (int)($e['status'] ?? 0) >= 400));
    $success = count(array_filter($entries, fn($e) => (int)($e['status'] ?? 0) === 200));
    $shown = count($filtered);
  ?>
  <div class="stats">
    <div class="stat"><div class="label">Total</div><div class="val"><?php echo $total; ?></div></div>
    <div class="stat"><div class="label">200 OK</div><div class="val" style="color:var(--success)"><?php echo $success; ?></div></div>
    <div class="stat"><div class="label">Errors (4xx/5xx)</div><div class="val" style="color:var(--danger)"><?php echo $errors; ?></div></div>
    <div class="stat"><div class="label">Shown</div><div class="val"><?php echo $shown; ?></div></div>
  </div>

  <?php if (empty($filtered)): ?>
    <div class="empty">No log entries yet. Requests from the app will appear here after traffic.</div>
  <?php else: ?>
    <table>
      <thead>
        <tr>
          <th>Time</th>
          <th>Method</th>
          <th>Route</th>
          <th>Status</th>
          <th>Message</th>
          <th>IP</th>
          <th>Device</th>
          <th>Country</th>
          <th>State</th>
          <th>City / exact place</th>
          <th>Latitude</th>
          <th>Longitude</th>
          <th>Street address</th>
        </tr>
      </thead>
      <tbody>
        <?php foreach ($filtered as $e): ?>
          <?php
            $code = (int) ($e['status'] ?? 0);
            $cls = $code >= 500 ? 'b5' : ($code >= 400 ? 'b4' : 'b2');
          ?>
          <tr>
            <td><?php echo htmlspecialchars($e['time'] ?? '', ENT_QUOTES); ?></td>
            <td><?php echo htmlspecialchars($e['method'] ?? '', ENT_QUOTES); ?></td>
            <td class="route"><?php echo htmlspecialchars($e['route'] ?? '', ENT_QUOTES); ?></td>
            <td><span class="badge <?php echo $cls; ?>"><?php echo $code; ?></span></td>
            <td class="msg"><?php echo htmlspecialchars($e['message'] ?? '', ENT_QUOTES); ?></td>
            <td><?php echo htmlspecialchars($e['ip'] ?? '', ENT_QUOTES); ?></td>
            <?php
              $deviceText = trim((string) (($e['device'] ?? '') !== '' ? $e['device'] : 'Unknown device'));
              $platformText = trim((string) (($e['platform'] ?? '') . (($e['osVersion'] ?? '') !== '' ? ' ' . $e['osVersion'] : '')));
              $coords = (($e['latitude'] ?? null) !== null && ($e['longitude'] ?? null) !== null)
                ? number_format((float) $e['latitude'], 6) . ', ' . number_format((float) $e['longitude'], 6)
                : '—';
            ?>
            <td class="dev"><?php echo htmlspecialchars($deviceText, ENT_QUOTES); ?><?php if ($platformText !== ''): ?><br><span style="color:var(--muted)"><?php echo htmlspecialchars($platformText, ENT_QUOTES); ?></span><?php endif; ?></td>
            <td><?php echo htmlspecialchars($e['country'] ?? '', ENT_QUOTES) !== '' ? htmlspecialchars(($e['country'] . ((($e['countryCode'] ?? '') !== '') ? ' (' . $e['countryCode'] . ')' : '')), ENT_QUOTES) : '—'; ?></td>
            <td><?php echo htmlspecialchars($e['state'] ?? '', ENT_QUOTES) !== '' ? htmlspecialchars($e['state'], ENT_QUOTES) : '—'; ?></td>
            <td class="loc"><?php echo htmlspecialchars($e['city'] ?? '', ENT_QUOTES) !== '' ? htmlspecialchars($e['city'], ENT_QUOTES) : '—'; ?></td>
            <td><?php echo htmlspecialchars($coords, ENT_QUOTES); ?></td>
            <td><?php echo htmlspecialchars($coords, ENT_QUOTES); ?></td>
            <td class="loc"><?php echo htmlspecialchars($e['streetAddress'] ?? '', ENT_QUOTES) !== '' ? htmlspecialchars($e['streetAddress'], ENT_QUOTES) : '—'; ?><?php if (($e['postalCode'] ?? '') !== ''): ?><br><span style="color:var(--muted)"><?php echo htmlspecialchars($e['postalCode'], ENT_QUOTES); ?></span><?php endif; ?></td>
          </tr>
        <?php endforeach; ?>
      </tbody>
    </table>
  <?php endif; ?>

  <div class="footer">Log file: <?php echo htmlspecialchars($logFile, ENT_QUOTES); ?> &middot; Newest first. Auto-refresh not enabled; reload to update.</div>
</div>
<script>
  function applyTheme(mode) {
    document.body.classList.toggle('light', mode === 'light');
    localStorage.setItem('logdash_theme', mode);
  }
  function toggleTheme() {
    const current = localStorage.getItem('logdash_theme') || 'dark';
    applyTheme(current === 'dark' ? 'light' : 'dark');
  }
  applyTheme(localStorage.getItem('logdash_theme') || 'dark');
</script>
</body>
</html>
