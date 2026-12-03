<?php
declare(strict_types=1);

require_once __DIR__ . '/common.php';
startBallotSession();

if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
    header('Allow: GET');
    respond(405, ['message' => 'This request method is not supported.']);
}

$user = currentUser();
if ($user !== null) {
    $user = requireUser();
}

try {
    $pdo = getDatabaseConnection();
    $statement = $pdo->prepare(
        'SELECT e.id, e.title, e.description, e.opens_at, e.closes_at, e.status,
                (e.status = \'open\' AND e.opens_at <= NOW() AND e.closes_at > NOW()) AS is_currently_open,
                (SELECT COUNT(*) FROM candidates c WHERE c.election_id = e.id AND c.status = \'approved\') AS candidate_count,
                (SELECT COUNT(*) FROM ballots b WHERE b.election_id = e.id) AS ballot_count,
                (SELECT COUNT(*) FROM voter_participation vp WHERE vp.election_id = e.id AND vp.voter_id = :voter_id) AS has_voted
         FROM elections e
         ORDER BY e.opens_at DESC, e.id DESC'
    );
    $statement->execute(['voter_id' => $user['id'] ?? 0]);
    $elections = $statement->fetchAll();

    $candidateQuery = $pdo->prepare(
        'SELECT id, name, position, affiliation, statement, status
         FROM candidates
         WHERE election_id = :election_id
           AND (:is_admin = 1 OR status = \'approved\')
         ORDER BY name'
    );
    foreach ($elections as &$election) {
        $election['id'] = (int) $election['id'];
        $isOpen = (int) $election['is_currently_open'] === 1;
        unset($election['is_currently_open']);
        $election['candidateCount'] = (int) $election['candidate_count'];
        $election['ballotCount'] = (int) $election['ballot_count'];
        $election['hasVoted'] = (int) $election['has_voted'] > 0;
        unset($election['candidate_count'], $election['ballot_count'], $election['has_voted']);
        $election['canVote'] = $isOpen
            && $user !== null
            && $user['role'] === 'voter'
            && $user['eligibilityStatus'] === 'verified'
            && !$election['hasVoted'];

        $candidateQuery->execute([
            'election_id' => $election['id'],
            'is_admin' => $user !== null && in_array($user['role'], ['admin', 'auditor'], true) ? 1 : 0,
        ]);
        $election['candidates'] = $candidateQuery->fetchAll();
        foreach ($election['candidates'] as &$candidate) {
            $candidate['id'] = (int) $candidate['id'];
        }
        unset($candidate);

        if ($election['status'] === 'closed') {
            $election['results'] = getElectionResults($pdo, $election['id']);
        } else {
            $election['results'] = [];
        }
    }
    unset($election);
} catch (PDOException $exception) {
    error_log('Ballot elections database error: ' . $exception->getMessage());
    respond(503, ['message' => 'Election information is temporarily unavailable.']);
}

respond(200, ['elections' => $elections]);

function getElectionResults(PDO $pdo, int $electionId): array
{
    $statement = $pdo->prepare(
        'SELECT c.id AS candidate_id, c.name, c.position, c.affiliation, COUNT(b.id) AS votes
         FROM candidates c
         LEFT JOIN ballots b ON b.candidate_id = c.id AND b.election_id = c.election_id
         WHERE c.election_id = :election_id AND c.status = \'approved\'
         GROUP BY c.id, c.name, c.position, c.affiliation
         ORDER BY votes DESC, c.name'
    );
    $statement->execute(['election_id' => $electionId]);
    return array_map(static function (array $row): array {
        return [
            'candidateId' => (int) $row['candidate_id'],
            'name' => $row['name'],
            'position' => $row['position'],
            'affiliation' => $row['affiliation'],
            'votes' => (int) $row['votes'],
        ];
    }, $statement->fetchAll());
}
