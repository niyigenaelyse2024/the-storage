0<?php
declare(strict_types=1);

require_once __DIR__ . '/common.php';
startBallotSession();
$actor = requireUser();

if ($_SERVER['REQUEST_METHOD'] === 'GET') {
    if (!in_array($actor['role'] ?? '', ['admin', 'auditor'], true)) {
        respond(403, ['message' => 'You do not have permission to view this report.']);
    }
    try {
        $pdo = getDatabaseConnection();
        $view = $_GET['view'] ?? 'reports';
        if ($view === 'users') {
            requireUser('admin');
            $users = $pdo->query(
                'SELECT id, first_name, last_name, email, role, approval_status, eligibility_status, created_at
                 FROM users ORDER BY created_at DESC, id DESC'
            )->fetchAll();
            respond(200, ['users' => $users]);
        }
        if ($view === 'audit') {
            $events = $pdo->query(
                'SELECT a.action, a.details, a.created_at, u.first_name, u.last_name
                 FROM audit_log a LEFT JOIN users u ON u.id = a.actor_id
                 ORDER BY a.created_at DESC, a.id DESC LIMIT 100'
            )->fetchAll();
            respond(200, ['events' => $events]);
        }
        if ($view !== 'reports') {
            respond(400, ['message' => 'Choose a supported report view.']);
        }

        $summary = $pdo->query(
            'SELECT
                (SELECT COUNT(*) FROM users WHERE role = \'voter\') AS registered_voters,
                (SELECT COUNT(*) FROM users WHERE role = \'voter\' AND approval_status = \'approved\' AND eligibility_status = \'verified\') AS verified_voters,
                (SELECT COUNT(*) FROM elections) AS election_count,
                (SELECT COUNT(*) FROM elections WHERE status = \'open\'
                    AND opens_at <= NOW() AND closes_at > NOW()) AS active_elections,
                (SELECT COUNT(*) FROM ballots) AS ballot_count'
        )->fetch();

        $statement = $pdo->query(
            'SELECT e.id, e.title, e.description, e.opens_at, e.closes_at, e.status,
                    (SELECT COUNT(*) FROM voter_participation vp WHERE vp.election_id = e.id) AS participation_count,
                    (SELECT COUNT(*) FROM ballots b WHERE b.election_id = e.id) AS ballot_count,
                    (SELECT COUNT(*) FROM candidates c WHERE c.election_id = e.id AND c.status = \'pending\') AS pending_candidates,
                    (SELECT COUNT(*) FROM candidates c WHERE c.election_id = e.id AND c.status = \'approved\') AS approved_candidates
             FROM elections e ORDER BY e.created_at DESC, e.id DESC'
        );
        $elections = $statement->fetchAll();

        $resultQuery = $pdo->prepare(
            'SELECT c.id AS candidate_id, c.name, c.position, c.affiliation, COUNT(b.id) AS votes
             FROM candidates c
             LEFT JOIN ballots b ON b.candidate_id = c.id AND b.election_id = c.election_id
             WHERE c.election_id = :election_id AND c.status = \'approved\'
             GROUP BY c.id, c.name, c.position, c.affiliation
             ORDER BY votes DESC, c.name'
        );
        foreach ($elections as &$election) {
            $election['id'] = (int) $election['id'];
            foreach (['participation_count', 'ballot_count', 'pending_candidates', 'approved_candidates'] as $key) {
                $election[$key] = (int) $election[$key];
            }
            if ($election['status'] === 'closed' || $actor['role'] === 'admin') {
                $resultQuery->execute(['election_id' => $election['id']]);
                $election['results'] = array_map(static function (array $row): array {
                    return [
                        'candidateId' => (int) $row['candidate_id'],
                        'name' => $row['name'],
                        'position' => $row['position'],
                        'affiliation' => $row['affiliation'],
                        'votes' => (int) $row['votes'],
                    ];
                }, $resultQuery->fetchAll());
            } else {
                $election['results'] = [];
            }
        }
        unset($election);
        $summary = array_map('intval', $summary);
        respond(200, ['summary' => $summary, 'elections' => $elections]);
    } catch (PDOException $exception) {
        error_log('Ballot admin read error: ' . $exception->getMessage());
        respond(503, ['message' => 'Administrative data is temporarily unavailable.']);
    }
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    header('Allow: GET, POST');
    respond(405, ['message' => 'This request method is not supported.']);
}

requireUser('admin');
requireCsrfToken();
$input = requestJson();
$action = $input['action'] ?? '';
try {
    $pdo = getDatabaseConnection();
} catch (PDOException $exception) {
    error_log('Ballot admin database error: ' . $exception->getMessage());
    respond(503, ['message' => 'Administrative updates are temporarily unavailable.']);
}

try {
    if ($action === 'set-eligibility') {
        $userId = filter_var($input['userId'] ?? null, FILTER_VALIDATE_INT);
        $status = $input['status'] ?? '';
        if (!$userId || !in_array($status, ['verified', 'rejected', 'pending'], true)) {
            respond(422, ['message' => 'Choose a voter and a valid eligibility status.']);
        }
        $statement = $pdo->prepare(
            'UPDATE users SET eligibility_status = :status
             WHERE id = :id AND role = \'voter\''
        );
        $statement->execute(['status' => $status, 'id' => $userId]);
        if ($statement->rowCount() === 0) {
            $check = $pdo->prepare('SELECT id FROM users WHERE id = :id AND role = \'voter\'');
            $check->execute(['id' => $userId]);
            if (!$check->fetch()) {
                respond(404, ['message' => 'That voter account was not found.']);
            }
        }
        recordAuditEvent($pdo, (int) $actor['id'], 'voter_eligibility_updated', 'Updated voter ' . $userId . ' eligibility to ' . $status . '.');
        respond(200, ['message' => 'Voter eligibility updated.']);
    }

    if ($action === 'set-account-status') {
        $userId = filter_var($input['userId'] ?? null, FILTER_VALIDATE_INT);
        $status = $input['status'] ?? '';
        if (!$userId || !in_array($status, ['approved', 'rejected'], true)) {
            respond(422, ['message' => 'Choose an account and a valid approval status.']);
        }
        if ($userId === (int) $actor['id']) {
            respond(409, ['message' => 'You cannot change approval for your own administrator account.']);
        }
        $statement = $pdo->prepare(
            'UPDATE users SET approval_status = :status
             WHERE id = :id AND role <> \'admin\''
        );
        $statement->execute(['status' => $status, 'id' => $userId]);
        if ($statement->rowCount() === 0) {
            $check = $pdo->prepare('SELECT id FROM users WHERE id = :id AND role <> \'admin\'');
            $check->execute(['id' => $userId]);
            if (!$check->fetch()) {
                respond(404, ['message' => 'That user account was not found or cannot be changed.']);
            }
        }
        recordAuditEvent($pdo, (int) $actor['id'], 'user_account_' . $status, 'Set account ' . $userId . ' to ' . $status . '.');
        respond(200, ['message' => 'User account approval updated.']);
    }

    if ($action === 'set-role') {
        $userId = filter_var($input['userId'] ?? null, FILTER_VALIDATE_INT);
        $role = $input['role'] ?? '';
        if (!$userId || !in_array($role, ['voter', 'candidate', 'auditor'], true)) {
            respond(422, ['message' => 'Choose a user and a supported account category.']);
        }
        if ($userId === (int) $actor['id']) {
            respond(409, ['message' => 'You cannot change your own administrator category.']);
        }
        $statement = $pdo->prepare(
            'UPDATE users SET role = :role
             WHERE id = :id AND role <> \'admin\''
        );
        $statement->execute(['role' => $role, 'id' => $userId]);
        if ($statement->rowCount() === 0) {
            $check = $pdo->prepare('SELECT id, role FROM users WHERE id = :id');
            $check->execute(['id' => $userId]);
            $existing = $check->fetch();
            if (!$existing || $existing['role'] === 'admin') {
                respond(404, ['message' => 'That user account was not found or cannot be changed.']);
            }
        }
        recordAuditEvent($pdo, (int) $actor['id'], 'user_account_category_updated', 'Updated account ' . $userId . ' category to ' . $role . '.');
        respond(200, ['message' => 'User account category updated.']);
    }

    if ($action === 'update-election-dates') {
        $electionId = filter_var($input['electionId'] ?? null, FILTER_VALIDATE_INT);
        $opensAt = is_string($input['opensAt'] ?? null) ? $input['opensAt'] : '';
        $closesAt = is_string($input['closesAt'] ?? null) ? $input['closesAt'] : '';
        $validDate = static function (string $value): bool {
            $date = DateTimeImmutable::createFromFormat('!Y-m-d\TH:i', $value);
            return $date !== false && $date->format('Y-m-d\TH:i') === $value;
        };
        if (!$electionId || !$validDate($opensAt) || !$validDate($closesAt) || strcmp($opensAt, $closesAt) >= 0) {
            respond(422, ['message' => 'Choose valid voting dates and make sure the closing date is after the opening date.']);
        }

        $statement = $pdo->prepare(
            'UPDATE elections SET opens_at = :opens_at, closes_at = :closes_at WHERE id = :id'
        );
        $statement->execute([
            'opens_at' => str_replace('T', ' ', $opensAt) . ':00',
            'closes_at' => str_replace('T', ' ', $closesAt) . ':00',
            'id' => $electionId,
        ]);
        if ($statement->rowCount() === 0) {
            $check = $pdo->prepare('SELECT id, opens_at, closes_at FROM elections WHERE id = :id');
            $check->execute(['id' => $electionId]);
            $existing = $check->fetch();
            if (!$existing) {
                respond(404, ['message' => 'That election was not found.']);
            }
            if (
                $existing['opens_at'] !== str_replace('T', ' ', $opensAt) . ':00' ||
                $existing['closes_at'] !== str_replace('T', ' ', $closesAt) . ':00'
            ) {
                respond(409, ['message' => 'The voting dates were not changed.']);
            }
        }
        recordAuditEvent($pdo, (int) $actor['id'], 'election_dates_updated', 'Updated election ' . $electionId . ' voting dates.');
        respond(200, ['message' => 'Election voting dates updated.']);
    }

    if ($action === 'set-election-status') {
        $electionId = filter_var($input['electionId'] ?? null, FILTER_VALIDATE_INT);
        $status = $input['status'] ?? '';
        if (!$electionId || !in_array($status, ['draft', 'open', 'closed'], true)) {
            respond(422, ['message' => 'Choose an election and a valid status.']);
        }
        if ($status === 'open') {
            $ready = $pdo->prepare(
                'SELECT e.id,
                        (SELECT COUNT(*) FROM candidates c WHERE c.election_id = e.id AND c.status = \'approved\') AS approved_candidates
                 FROM elections e
                 WHERE e.id = :id AND e.closes_at > NOW()'
            );
            $ready->execute(['id' => $electionId]);
            $election = $ready->fetch();
            if (!$election) {
                respond(409, ['message' => 'This election closing date has passed.']);
            }
            if ((int) $election['approved_candidates'] < 2) {
                respond(409, ['message' => 'An election needs at least two approved candidates before it can open.']);
            }
        }
        $statement = $pdo->prepare(
            'UPDATE elections SET status = :status WHERE id = :id'
        );
        $statement->execute(['status' => $status, 'id' => $electionId]);
        if ($statement->rowCount() === 0) {
            $check = $pdo->prepare('SELECT id, status FROM elections WHERE id = :id');
            $check->execute(['id' => $electionId]);
            $existing = $check->fetch();
            if (!$existing) {
                respond(404, ['message' => 'That election was not found.']);
            }
            if ($existing['status'] !== $status) {
                respond(409, ['message' => 'The election status was not changed.']);
            }
        }
        recordAuditEvent($pdo, (int) $actor['id'], 'election_status_updated', 'Updated election ' . $electionId . ' status to ' . $status . '.');
        respond(200, ['message' => 'Election status updated.']);
    }

    if ($action === 'create-election') {
        $title = trim(is_string($input['title'] ?? null) ? $input['title'] : '');
        $description = trim(is_string($input['description'] ?? null) ? $input['description'] : '');
        $opensAt = is_string($input['opensAt'] ?? null) ? $input['opensAt'] : '';
        $closesAt = is_string($input['closesAt'] ?? null) ? $input['closesAt'] : '';
        $candidateEntries = $input['candidates'] ?? null;
        $validDate = static function (string $value): bool {
            $date = DateTimeImmutable::createFromFormat('!Y-m-d\TH:i', $value);
            return $date !== false && $date->format('Y-m-d\TH:i') === $value;
        };
        if (
            $title === '' || strlen($title) > 160 || $description === '' ||
            strlen($description) > 5000 || !$validDate($opensAt) || !$validDate($closesAt) ||
            strcmp($opensAt, $closesAt) >= 0 || !is_array($candidateEntries) ||
            count($candidateEntries) < 2 || count($candidateEntries) > 20
        ) {
            respond(422, ['message' => 'Enter an election title, description, valid voting dates, and between 2 and 20 candidates with names and titles.']);
        }
        $cleanCandidates = [];
        foreach ($candidateEntries as $entry) {
            if (is_string($entry)) {
                $name = trim($entry);
                $position = 'Candidate';
            } elseif (is_array($entry)) {
                $name = trim(is_string($entry['name'] ?? null) ? $entry['name'] : '');
                $position = trim(is_string($entry['title'] ?? null) ? $entry['title'] : '');
            } else {
                respond(422, ['message' => 'Each candidate must have a name and a title.']);
            }
            if ($name === '' || strlen($name) > 120 || $position === '' || strlen($position) > 120) {
                respond(422, ['message' => 'Each candidate name and title must be between 1 and 120 characters.']);
            }
            $cleanCandidates[] = ['name' => $name, 'position' => $position];
        }
        if (count(array_unique(array_map(static fn(array $candidate): string => strtolower($candidate['name']), $cleanCandidates))) !== count($cleanCandidates)) {
            respond(422, ['message' => 'Candidate names must be unique within an election.']);
        }

        $pdo->beginTransaction();
        $statement = $pdo->prepare(
            'INSERT INTO elections (title, description, opens_at, closes_at, status, created_by)
             VALUES (:title, :description, :opens_at, :closes_at, \'draft\', :created_by)'
        );
        $statement->execute([
            'title' => $title,
            'description' => $description,
            'opens_at' => str_replace('T', ' ', $opensAt) . ':00',
            'closes_at' => str_replace('T', ' ', $closesAt) . ':00',
            'created_by' => $actor['id'],
        ]);
        $electionId = (int) $pdo->lastInsertId();
        $candidateStatement = $pdo->prepare(
            'INSERT INTO candidates (election_id, name, position, statement, status)
             VALUES (:election_id, :name, :position, :statement, \'approved\')'
        );
        foreach ($cleanCandidates as $candidate) {
            $candidateStatement->execute([
                'election_id' => $electionId,
                'name' => $candidate['name'],
                'position' => $candidate['position'],
                'statement' => 'Candidate information to be provided.',
            ]);
        }
        recordAuditEvent($pdo, (int) $actor['id'], 'election_created', 'Created election ' . $electionId . '.');
        $pdo->commit();
        respond(201, ['message' => 'Election created as a draft.', 'electionId' => $electionId]);
    }
} catch (PDOException $exception) {
    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }
    error_log('Ballot admin update error: ' . $exception->getMessage());
    respond(503, ['message' => 'The requested change could not be saved.']);
}

respond(400, ['message' => 'Choose a supported administrative action.']);
