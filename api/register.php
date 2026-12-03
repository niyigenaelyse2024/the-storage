<?php
declare(strict_types=1);

require_once __DIR__ . '/common.php';
startBallotSession();

if ($_SERVER['REQUEST_METHOD'] === 'GET') {
    if (!isset($_SESSION['csrf_token'])) {
        $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
    }

    try {
        $adminAvailable = isLocalRequest() && isAdminAccountAvailable(getDatabaseConnection());
    } catch (PDOException $exception) {
        error_log('Ballot admin availability check failed: ' . $exception->getMessage());
        respond(503, ['message' => 'Account settings are temporarily unavailable.']);
    }
    respond(200, ['csrfToken' => $_SESSION['csrf_token'], 'adminAvailable' => $adminAvailable]);
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    header('Allow: GET, POST');
    respond(405, ['message' => 'This request method is not supported.']);
}

$contentType = strtolower(trim(explode(';', $_SERVER['CONTENT_TYPE'] ?? '')[0]));
if ($contentType !== 'application/json') {
    respond(415, ['message' => 'Send the registration form as JSON.']);
}

$contentLength = (int) ($_SERVER['CONTENT_LENGTH'] ?? 0);
if ($contentLength > 16384) {
    respond(413, ['message' => 'The submitted form is too large.']);
}

$csrfToken = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '';
$sessionToken = $_SESSION['csrf_token'] ?? '';
if (!is_string($csrfToken) || !is_string($sessionToken) || $sessionToken === '' || !hash_equals($sessionToken, $csrfToken)) {
    respond(403, ['message' => 'Your session expired. Refresh the page and try again.']);
}

$rawBody = file_get_contents('php://input', false, null, 0, 16385);
if ($rawBody === false) {
    respond(400, ['message' => 'The submitted form could not be read.']);
}
if (strlen($rawBody) > 16384) {
    respond(413, ['message' => 'The submitted form is too large.']);
}

try {
    $input = json_decode($rawBody, true, 16, JSON_THROW_ON_ERROR);
} catch (JsonException) {
    respond(400, ['message' => 'The submitted form could not be read.']);
}

if (!is_array($input)) {
    respond(400, ['message' => 'The submitted form could not be read.']);
}

$firstName = trim(is_string($input['firstName'] ?? null) ? $input['firstName'] : '');
$lastName = trim(is_string($input['lastName'] ?? null) ? $input['lastName'] : '');
$email = strtolower(trim(is_string($input['email'] ?? null) ? $input['email'] : ''));
$password = is_string($input['password'] ?? null) ? $input['password'] : '';
$requestedRole = is_string($input['role'] ?? null) ? $input['role'] : 'voter';
$consentConfirmed = ($input['consentConfirmed'] ?? false) === true;
$firstNameValid = preg_match('/\A.{1,60}\z/us', $firstName) === 1;
$lastNameValid = preg_match('/\A.{1,60}\z/us', $lastName) === 1;

if (
    !$firstNameValid ||
    !$lastNameValid ||
    !filter_var($email, FILTER_VALIDATE_EMAIL) ||
    strlen($email) > 254 ||
    strlen($password) < 8 ||
    strlen($password) > 72 ||
    preg_match('/[\x00-\x1F\x7F]/', $password) === 1 ||
    !in_array($requestedRole, ['voter', 'auditor', 'admin'], true) ||
    !$consentConfirmed
) {
    respond(422, ['message' => 'Check your name, email, password, and confirmation, then try again.']);
}

try {
    $pdo = getDatabaseConnection();
    $bootstrapAdmin = $requestedRole === 'admin';
    if ($bootstrapAdmin && (!isLocalRequest() || !isAdminAccountAvailable($pdo))) {
        respond(409, ['message' => 'Administrator registration is closed. An administrator account already exists or this is not a local setup request.']);
    }

    $approvalStatus = $bootstrapAdmin ? 'approved' : 'pending';
    $eligibilityStatus = $bootstrapAdmin ? 'verified' : 'pending';
    $statement = $pdo->prepare(
        'INSERT INTO users (first_name, last_name, email, password_hash, role, approval_status, eligibility_status)
         VALUES (:first_name, :last_name, :email, :password_hash, :role, :approval_status, :eligibility_status)'
    );
    $statement->execute([
        'first_name' => $firstName,
        'last_name' => $lastName,
        'email' => $email,
        'password_hash' => password_hash($password, PASSWORD_DEFAULT),
        'role' => $requestedRole,
        'approval_status' => $approvalStatus,
        'eligibility_status' => $eligibilityStatus,
    ]);
} catch (PDOException $exception) {
    if (($exception->errorInfo[1] ?? null) === 1062) {
        if (str_contains($exception->getMessage(), 'uq_users_single_admin')) {
            respond(409, ['message' => 'An administrator account already exists. Only one administrator is allowed.']);
        }
        respond(409, ['message' => 'An account with that email address already exists.']);
    }

    error_log('Ballot registration database error: ' . $exception->getMessage());
    respond(503, ['message' => 'Registration is temporarily unavailable. Check the database setup and try again.']);
} catch (Throwable $exception) {
    error_log('Ballot registration error: ' . $exception->getMessage());
    respond(500, ['message' => 'Registration could not be completed. Please try again later.']);
}

respond(201, [
    'message' => $requestedRole === 'admin'
        ? 'The first administrator account has been created.'
        : 'Your account has been created and is waiting for administrator approval.',
    'email' => $email,
    'role' => $requestedRole,
    'approvalStatus' => $approvalStatus,
    'eligibilityStatus' => $eligibilityStatus,
]);
