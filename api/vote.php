<?php
declare(strict_types=1);

require_once __DIR__ . '/common.php';
startBallotSession();
requireUser('voter');
requireCsrfToken();
$user = currentUser();

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    header('Allow: POST');
    respond(405, ['message' => 'This request method is not supported.']);
}

$input = requestJson();
$electionId = filter_var($input['electionId'] ?? null, FILTER_VALIDATE_INT);
$candidateId = filter_var($input['candidateId'] ?? null, FILTER_VALIDATE_INT);
if (!$electionId || !$candidateId) {
    respond(422, ['message' => 'Select an election and candidate.']);
}
if (($user['eligibilityStatus'] ?? '') !== 'verified') {
    respond(403, ['message' => 'Your voter eligibility must be verified before you can vote.']);
}

$pdo = null;
try {
    $pdo = getDatabaseConnection();
    $pdo->beginTransaction();

    $eligibilityStatement = $pdo->prepare(
        'SELECT id FROM users
         WHERE id = :voter_id AND role = \'voter\' AND eligibility_status = \'verified\'
         FOR UPDATE'
    );
    $eligibilityStatement->execute(['voter_id' => $user['id']]);
    if (!$eligibilityStatement->fetch()) {
        $pdo->rollBack();
        respond(403, ['message' => 'Your voter eligibility must be verified before you can vote.']);
    }

    $electionStatement = $pdo->prepare(
        'SELECT id FROM elections
         WHERE id = :id AND status = \'open\'
           AND opens_at <= NOW() AND closes_at > NOW()
         FOR UPDATE'
    );
    $electionStatement->execute(['id' => $electionId]);
    if (!$electionStatement->fetch()) {
        $pdo->rollBack();
        respond(409, ['message' => 'This election is not currently open for voting.']);
    }

    $candidateStatement = $pdo->prepare(
        'SELECT id FROM candidates
         WHERE id = :candidate_id AND election_id = :election_id AND status = \'approved\''
    );
    $candidateStatement->execute([
        'candidate_id' => $candidateId,
        'election_id' => $electionId,
    ]);
    if (!$candidateStatement->fetch()) {
        $pdo->rollBack();
        respond(422, ['message' => 'That candidate is not available in this election.']);
    }

    $participationStatement = $pdo->prepare(
        'INSERT INTO voter_participation (election_id, voter_id) VALUES (:election_id, :voter_id)'
    );
    $participationStatement->execute([
        'election_id' => $electionId,
        'voter_id' => $user['id'],
    ]);

    $ballotStatement = $pdo->prepare(
        'INSERT INTO ballots (election_id, candidate_id) VALUES (:election_id, :candidate_id)'
    );
    $ballotStatement->execute([
        'election_id' => $electionId,
        'candidate_id' => $candidateId,
    ]);

    $pdo->commit();
} catch (PDOException $exception) {
    if ($pdo instanceof PDO && $pdo->inTransaction()) {
        $pdo->rollBack();
    }
    if (($exception->errorInfo[1] ?? null) === 1062) {
        respond(409, ['message' => 'A ballot has already been recorded for this election.']);
    }
    error_log('Ballot vote database error: ' . $exception->getMessage());
    respond(503, ['message' => 'Your ballot could not be recorded. Please try again.']);
}

respond(201, ['message' => 'Your ballot has been recorded. Your selection is not linked to your voter account.']);
