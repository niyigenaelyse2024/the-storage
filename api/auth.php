<?php
declare(strict_types=1);

require_once __DIR__ . '/common.php';
startBallotSession();

if ($_SERVER['REQUEST_METHOD'] === 'GET') {
    $user = currentUser();
    if ($user !== null) {
        $user = requireUser();
    }
    try {
        $adminAvailable = isLocalRequest() && isAdminAccountAvailable(getDatabaseConnection());
    } catch (PDOException $exception) {
        error_log('Ballot admin availability check failed: ' . $exception->getMessage());
        respond(503, ['message' => 'Account settings are temporarily unavailable.']);
    }
    respond(200, [
        'csrfToken' => ensureCsrfToken(),
        'user' => $user,
        'adminAvailable' => $adminAvailable,
    ]);
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    header('Allow: GET, POST');
    respond(405, ['message' => 'This request method is not supported.']);
}

requireCsrfToken();
$input = requestJson();
$action = $input['action'] ?? '';

if ($action === 'logout') {
    $_SESSION = [];
    if (ini_get('session.use_cookies')) {
        $cookie = session_get_cookie_params();
        setcookie(session_name(), '', [
            'expires' => time() - 42000,
            'path' => $cookie['path'],
            'domain' => $cookie['domain'],
            'secure' => $cookie['secure'],
            'httponly' => $cookie['httponly'],
            'samesite' => $cookie['samesite'] ?? 'Strict',
        ]);
    }
    session_destroy();
    respond(200, ['message' => 'You have been signed out.']);
}

if ($action === 'update-profile') {
    $actor = requireUser();
    $firstName = trim(is_string($input['firstName'] ?? null) ? $input['firstName'] : '');
    $lastName = trim(is_string($input['lastName'] ?? null) ? $input['lastName'] : '');
    $email = strtolower(trim(is_string($input['email'] ?? null) ? $input['email'] : ''));
    $currentPassword = is_string($input['currentPassword'] ?? null) ? $input['currentPassword'] : '';
    $newPassword = is_string($input['newPassword'] ?? null) ? $input['newPassword'] : '';
    $confirmNewPassword = is_string($input['confirmNewPassword'] ?? null) ? $input['confirmNewPassword'] : '';
    $firstNameValid = preg_match('/\A.{1,60}\z/us', $firstName) === 1;
    $lastNameValid = preg_match('/\A.{1,60}\z/us', $lastName) === 1;

    if (
        !$firstNameValid ||
        !$lastNameValid ||
        !filter_var($email, FILTER_VALIDATE_EMAIL) ||
        strlen($email) > 254 ||
        $currentPassword === '' ||
        strlen($currentPassword) > 72 ||
        ($newPassword !== '' && (
            strlen($newPassword) < 8 ||
            strlen($newPassword) > 72 ||
            preg_match('/[\x00-\x1F\x7F]/', $newPassword) === 1
        )) ||
        $newPassword !== $confirmNewPassword
    ) {
        respond(422, ['message' => 'Check your name, email, current password, and new password fields.']);
    }

    try {
        $pdo = getDatabaseConnection();
        $statement = $pdo->prepare('SELECT password_hash FROM users WHERE id = :id LIMIT 1');
        $statement->execute(['id' => $actor['id']]);
        $storedPassword = $statement->fetchColumn();
        if (!is_string($storedPassword) || !password_verify($currentPassword, $storedPassword)) {
            respond(403, ['message' => 'Your current password is incorrect.']);
        }

        $pdo->beginTransaction();
        if ($newPassword === '') {
            $statement = $pdo->prepare(
                'UPDATE users SET first_name = :first_name, last_name = :last_name, email = :email
                 WHERE id = :id'
            );
            $statement->execute([
                'first_name' => $firstName,
                'last_name' => $lastName,
                'email' => $email,
                'id' => $actor['id'],
            ]);
        } else {
            $statement = $pdo->prepare(
                'UPDATE users SET first_name = :first_name, last_name = :last_name, email = :email,
                    password_hash = :password_hash
                 WHERE id = :id'
            );
            $statement->execute([
                'first_name' => $firstName,
                'last_name' => $lastName,
                'email' => $email,
                'password_hash' => password_hash($newPassword, PASSWORD_DEFAULT),
                'id' => $actor['id'],
            ]);
        }
        recordAuditEvent($pdo, (int) $actor['id'], 'profile_updated', 'Updated account profile.');
        $pdo->commit();
    } catch (PDOException $exception) {
        if (isset($pdo) && $pdo->inTransaction()) {
            $pdo->rollBack();
        }
        if (($exception->errorInfo[1] ?? null) === 1062) {
            respond(409, ['message' => 'An account with that email address already exists.']);
        }
        error_log('Ballot profile update database error: ' . $exception->getMessage());
        respond(503, ['message' => 'Profile changes are temporarily unavailable.']);
    } catch (Throwable $exception) {
        if (isset($pdo) && $pdo->inTransaction()) {
            $pdo->rollBack();
        }
        error_log('Ballot profile update error: ' . $exception->getMessage());
        respond(500, ['message' => 'Profile changes could not be saved. Please try again later.']);
    }

    $updatedUser = [
        'id' => (int) $actor['id'],
        'firstName' => $firstName,
        'lastName' => $lastName,
        'email' => $email,
        'role' => $actor['role'],
        'approvalStatus' => $actor['approvalStatus'],
        'eligibilityStatus' => $actor['eligibilityStatus'],
    ];
    $_SESSION['user'] = $updatedUser;
    respond(200, [
        'message' => $newPassword === '' ? 'Profile changes saved.' : 'Profile and password updated.',
        'user' => $updatedUser,
    ]);
}

if ($action !== 'login') {
    respond(400, ['message' => 'Choose a supported account action.']);
}

$email = strtolower(trim(is_string($input['email'] ?? null) ? $input['email'] : ''));
$password = is_string($input['password'] ?? null) ? $input['password'] : '';
if (!filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($email) > 254 || $password === '' || strlen($password) > 72) {
    respond(422, ['message' => 'Enter a valid email address and password.']);
}

try {
    $pdo = getDatabaseConnection();
    $statement = $pdo->prepare(
        'SELECT id, first_name, last_name, email, password_hash, role, approval_status, eligibility_status
         FROM users WHERE email = :email LIMIT 1'
    );
    $statement->execute(['email' => $email]);
    $user = $statement->fetch();
} catch (PDOException $exception) {
    error_log('Ballot login database error: ' . $exception->getMessage());
    respond(503, ['message' => 'Sign in is temporarily unavailable.']);
}

if (!$user || !password_verify($password, $user['password_hash'])) {
    respond(401, ['message' => 'The email or password is incorrect.']);
}
if ($user['approval_status'] !== 'approved') {
    respond(403, [
        'message' => $user['approval_status'] === 'rejected'
            ? 'This account was not approved. Contact the election administrator.'
            : 'Your account is waiting for administrator approval.',
    ]);
}

session_regenerate_id(true);
$_SESSION['user'] = [
    'id' => (int) $user['id'],
    'firstName' => $user['first_name'],
    'lastName' => $user['last_name'],
    'email' => $user['email'],
    'role' => $user['role'],
    'approvalStatus' => $user['approval_status'],
    'eligibilityStatus' => $user['eligibility_status'],
];
$_SESSION['csrf_token'] = bin2hex(random_bytes(32));

respond(200, [
    'message' => 'Signed in successfully.',
    'csrfToken' => $_SESSION['csrf_token'],
    'user' => $_SESSION['user'],
]);
