<?php
require_once __DIR__ . '/../../../config/cors.php';
handle_cors();
require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/auth.php';
require_once __DIR__ . '/../../../includes/validation.php';

$user = require_authenticated_user();
$input = get_json_input();
$region = sanitize_string($input['region'] ?? ($input['country'] ?? ''));

$mock = [
  ['plan_id'=>'e1','country_region'=>'Europe','plan_name'=>'Europe 5GB','data_gb'=>5,'validity_days'=>30,'price_minor'=>1200,'currency'=>'USD'],
  ['plan_id'=>'e2','country_region'=>'USA','plan_name'=>'USA 10GB','data_gb'=>10,'validity_days'=>30,'price_minor'=>1800,'currency'=>'USD'],
  ['plan_id'=>'e3','country_region'=>'Global','plan_name'=>'Global 3GB','data_gb'=>3,'validity_days'=>15,'price_minor'=>900,'currency'=>'USD'],
];
$results = [];
foreach ($mock as $e) {
  if ($region === '' || stripos($e['country_region'], $region) !== false) $results[] = $e;
}
json_success('eSIM plans', ['plans' => $results]);
