<?php
declare(strict_types=1);

require_once __DIR__ . '/database.php';

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: no-referrer');

function respond(int $status, array $body): never
{
    http_response_code($status);
    echo json_encode($body, JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE);
    exit;
}

function startBallotSession(): void
{
    if (session_status() === PHP_SESSION_ACTIVE) {
        return;
    }

    $scriptName = str_replace('\\', '/', $_SERVER['SCRIPT_NAME'] ?? '/api/index.php');
    $apiPath = rtrim(dirname($scriptName), '/');
    $basePath = rtrim(dirname($apiPath), '/');
    session_name('ballot_session');
    session_set_cookie_params([
        'lifetime' => 0,
        'path' => ($basePath === '' || $basePath === '.' ? '' : $basePath) . '/',
        'secure' => isset($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== '' && $_SERVER['HTTPS'] !== 'off',
        'httponly' => true,
        'samesite' => 'Strict',
    ]);
    session_start();
}

function ensureCsrfToken(): string
{
    if (!isset($_SESSION['csrf_token']) || !is_string($_SESSION['csrf_token'])) {
        $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
    }
    return $_SESSION['csrf_token'];
}

function isLocalRequest(): bool
{
    $address = $_SERVER['REMOTE_ADDR'] ?? '';
    return in_array($address, ['127.0.0.1', '::1', '::ffff:127.0.0.1'], true);
}

function isAdminAccountAvailable(PDO $pdo): bool
{
    return (int) $pdo->query("SELECT COUNT(*) FROM users WHERE role = 'admin'")->fetchColumn() === 0;
}

function requireCsrfToken(): void
{
    $provided = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '';
    $expected = $_SESSION['csrf_token'] ?? '';
    if (!is_string($provided) || !is_string($expected) || $expected === '' || !hash_equals($expected, $provided)) {
        respond(403, ['message' => 'Your session expired. Refresh the page and try again.']);
    }
}

function requestJson(): array
{
    $contentType = strtolower(trim(explode(';', $_SERVER['CONTENT_TYPE'] ?? '')[0]));
    if ($contentType !== 'application/json') {
        respond(415, ['message' => 'Send the request as JSON.']);
    }

    $body = file_get_contents('php://input', false, null, 0, 16385);
    if ($body === false) {
        respond(400, ['message' => 'The submitted data could not be read.']);
    }
    if (strlen($body) > 16384) {
        respond(413, ['message' => 'The submitted data is too large.']);
    }

    try {
        $data = json_decode($body, true, 16, JSON_THROW_ON_ERROR);
    } catch (JsonException) {
        respond(400, ['message' => 'The submitted data could not be read.']);
    }
    if (!is_array($data)) {
        respond(400, ['message' => 'The submitted data could not be read.']);
    }
    return $data;
}

function currentUser(): ?array
{
    $user = $_SESSION['user'] ?? null;
    return is_array($user) ? $user : null;
}

function requireUser(?string $role = null): array
{
    $user = currentUser();
    if ($user === null) {
        respond(401, ['message' => 'Sign in to continue.']);
    }

    try {
        $statement = getDatabaseConnection()->prepare(
            'SELECT id, first_name, last_name, email, role, approval_status, eligibility_status
             FROM users WHERE id = :id LIMIT 1'
        );
        $statement->execute(['id' => $user['id']]);
        $storedUser = $statement->fetch();
    } catch (PDOException $exception) {
        error_log('Ballot session database error: ' . $exception->getMessage());
        respond(503, ['message' => 'Account information is temporarily unavailable.']);
    }

    if (!$storedUser) {
        unset($_SESSION['user']);
        respond(401, ['message' => 'Your account is no longer available. Sign in again.']);
    }
    if ($storedUser['approval_status'] !== 'approved') {
        unset($_SESSION['user']);
        respond(403, [
            'message' => $storedUser['approval_status'] === 'rejected'
                ? 'This account was not approved. Contact the election administrator.'
                : 'Your account is waiting for administrator approval.',
        ]);
    }
    $user = [
        'id' => (int) $storedUser['id'],
        'firstName' => $storedUser['first_name'],
        'lastName' => $storedUser['last_name'],
        'email' => $storedUser['email'],
        'role' => $storedUser['role'],
        'approvalStatus' => $storedUser['approval_status'],
        'eligibilityStatus' => $storedUser['eligibility_status'],
    ];
    $_SESSION['user'] = $user;

    if ($role !== null && ($user['role'] ?? '') !== $role) {
        respond(403, ['message' => 'You do not have permission to perform this action.']);
    }
    return $user;
}

function recordAuditEvent(PDO $pdo, ?int $actorId, string $action, string $details): void
{
    $statement = $pdo->prepare(
        'INSERT INTO audit_log (actor_id, action, details) VALUES (:actor_id, :action, :details)'
    );
    $statement->execute([
        'actor_id' => $actorId,
        'action' => $action,
        'details' => $details,
    ]);
}
