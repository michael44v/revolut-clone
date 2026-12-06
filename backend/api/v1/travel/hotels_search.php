<?php
require_once __DIR__ . '/../../../config/cors.php';
handle_cors();
require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/auth.php';
require_once __DIR__ . '/../../../includes/validation.php';

$user = require_authenticated_user();
$input = get_json_input();
$city = sanitize_string($input['city'] ?? ($input['q'] ?? ''));
$checkIn = sanitize_string($input['checkIn'] ?? '');
$checkOut = sanitize_string($input['checkOut'] ?? '');
$guests = (int) ($input['guests'] ?? 1);

$mock = [
  ['hotel_id'=>'h1','name'=>'Grand Plaza Hotel','city'=>'London','country'=>'UK','rating'=>4.5,'price_minor'=>15000,'currency'=>'USD','image'=>'https://images.unsplash.com/photo-1566073771259-6a8506099945?w=400'],
  ['hotel_id'=>'h2','name'=>'Seaside Resort','city'=>'Barcelona','country'=>'Spain','rating'=>4.8,'price_minor'=>22000,'currency'=>'USD','image'=>'https://images.unsplash.com/photo-1520250497591-112f2f40a3f4?w=400'],
  ['hotel_id'=>'h3','name'=>'City Center Inn','city'=>'New York','country'=>'USA','rating'=>4.2,'price_minor'=>18000,'currency'=>'USD','image'=>'https://images.unsplash.com/photo-1551882547-ff40c63fe5fa?w=400'],
];
$results = [];
foreach ($mock as $h) {
  if ($city === '' || stripos($h['city'], $city) !== false) $results[] = $h;
}
json_success('Hotels found', ['hotels' => $results, 'checkIn' => $checkIn, 'checkOut' => $checkOut, 'guests' => $guests]);
EOF