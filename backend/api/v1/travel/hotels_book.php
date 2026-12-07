<?php
require_once __DIR__ . '/../../../config/cors.php';
handle_cors();
require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/auth.php';
require_once __DIR__ . '/../../../includes/validation.php';
require_once __DIR__ . '/../../../includes/rewards_functions.php';

$user = require_authenticated_user();
$conn = get_db_connection();
$input = get_json_input();

$hotelId = sanitize_string($input['hotelId'] ?? '');
$hotelName = sanitize_string($input['hotelName'] ?? '');
$city = sanitize_string($input['city'] ?? '');
$country = sanitize_string($input['country'] ?? '');
$checkIn = sanitize_string($input['checkIn'] ?? '');
$checkOut = sanitize_string($input['checkOut'] ?? '');
$guests = (int) ($input['guests'] ?? 1);
$totalMinor = (int) ($input['totalMinor'] ?? 0);
$currency = strtoupper(sanitize_string($input['currency'] ?? 'USD'));

if (!$hotelId || !$hotelName || !$checkIn || !$checkOut) json_error('Missing booking details', 400);

$bookingUid = 'hb_' . bin2hex(random_bytes(8));
$stmt = $conn->prepare("INSERT INTO hotel_bookings (booking_uid, user_id, provider, hotel_id, hotel_name, city, country, check_in, check_out, guests, total_minor, currency, status) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)");
$status = 'confirmed';
$provider = 'mock';
$stmt->bind_param("sisssssssiiss", $bookingUid, $user['id'], $provider, $hotelId, $hotelName, $city, $country, $checkIn, $checkOut, $guests, $totalMinor, $currency, $status);
$stmt->execute();
$stmt->close();

// record travel spend
$stmt = $conn->prepare("INSERT INTO travel_spend (user_id, category, country, currency, amount_minor, source_type, source_id) VALUES (?,?,?,?,?,?,?)");
$cat = 'hotel';
$spendType = 'hotel_booking';
$stmt->bind_param("isssiis", $user['id'], $cat, $country, $currency, $totalMinor, $spendType, $bookingUid);
$stmt->execute();
$stmt->close();

$pointsEarned = credit_revpoints_for_purchase((int) $user['id'], $totalMinor, $currency, 'hotel_booking', $bookingUid);

json_success('Booking confirmed', ['bookingUid' => $bookingUid, 'status' => $status, 'pointsEarned' => $pointsEarned]);
