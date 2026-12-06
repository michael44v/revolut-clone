<?php
require_once __DIR__ . '/../../../config/cors.php';
handle_cors();
require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/auth.php';
require_once __DIR__ . '/../../../includes/validation.php';

$user = require_authenticated_user();
$input = get_json_input();
$airport = strtoupper(sanitize_string($input['airport'] ?? ''));

$mock = [
  ['lounge_id'=>'l1','airport'=>'LHR','lounge_name'=>'Heathrow Lounge','price_minor'=>4500,'currency'=>'USD'],
  ['lounge_id'=>'l2','airport'=>'JFK','lounge_name'=>'JFK Terminal 4 Lounge','price_minor'=>5000,'currency'=>'USD'],
  ['lounge_id'=>'l3','airport'=>'DXB','lounge_name'=>'Dubai Marhaba Lounge','price_minor'=>4000,'currency'=>'USD'],
];
$results = [];
foreach ($mock as $l) {
  if ($airport === '' || $l['airport'] === $airport) $results[] = $l;
}
json_success('Lounges found', ['lounges' => $results]);
