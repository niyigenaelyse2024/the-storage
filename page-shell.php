<?php
declare(strict_types=1);

$initialPage = isset($initialPage) && is_string($initialPage) ? $initialPage : 'Sign in';
?>
<!doctype html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="theme-color" content="#101c36">
    <title>Online Voting Web</title>
    <link rel="stylesheet" href="assets/css/app.css">
    <script src="assets/js/app.js" defer></script>
</head>
<body>
    <div class="app-shell public-page">
        <aside class="sidebar" id="sidebar" aria-label="Main navigation">
            <a class="brand" href="overview.php" aria-label="Online Voting home">
                <span class="brand-mark" aria-hidden="true">O</span>
                <span>online voting</span>
            </a>
            <div class="workspace-label">WORKSPACE</div>
            <nav id="navigation"></nav>
            <div class="sidebar-bottom">
                <div class="secure-note"><span class="secure-dot"></span><span><strong id="sessionLabel">Signed out</strong><small id="sessionDetail">Sign in to continue</small></span></div>
                <button class="profile-button" id="profileButton" type="button" data-page="Profile settings" aria-label="Open profile settings">
                    <span class="avatar avatar-user" id="profileInitials">?</span>
                    <span class="profile-name"><strong id="profileName">Guest</strong><small id="profileRole">Not signed in</small></span>
                    <span class="profile-more" aria-hidden="true">···</span>
                </button>
            </div>
        </aside>

        <div class="main-column">
            <header class="topbar">
                <a class="topbar-brand" href="overview.php" aria-label="Online Voting home">
                    <span class="brand-mark" aria-hidden="true">O</span>
                    <span>Online Voting</span>
                </a>
                <button class="icon-button menu-button" id="menuButton" type="button" aria-label="Open navigation" aria-expanded="false">☰</button>
                <div class="breadcrumb"><span>Workspace</span><span class="breadcrumb-slash">/</span><strong id="pageTitle">Overview</strong></div>
                <div class="topbar-actions">
                    <button class="button button-primary button-small create-account-button" type="button" data-page="Create account">Create account</button>
                    <button class="button button-quiet button-small account-return-button" type="button" data-page="Sign in">← Sign in</button>
                    <button class="button button-quiet button-small logout-button" id="logoutButton" type="button" data-action="logout" hidden>Sign out</button>
                </div>
            </header>

            <main class="content" id="content" data-initial-page="<?= htmlspecialchars($initialPage, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8') ?>" tabindex="-1"></main>
            <footer class="footer"><span>© 2026 Ballot. Built for fair participation.</span><span><span class="footer-lock">▣</span> Your participation matters</span></footer>
        </div>
    </div>
    <div class="overlay" id="overlay"></div>
    <div class="toast-region" id="toastRegion" aria-live="polite" aria-atomic="true"></div>
    <dialog class="confirm-dialog" id="confirmDialog" aria-labelledby="dialogTitle">
        <form method="dialog" class="dialog-card" id="confirmForm">
            <button class="dialog-close" value="cancel" aria-label="Close dialog">×</button>
            <div class="dialog-icon" aria-hidden="true">✓</div>
            <h2 id="dialogTitle">Confirm your selection</h2>
            <p id="dialogCopy">Please review your choice before submitting.</p>
            <div class="dialog-choice" id="dialogChoice"></div>
            <p class="dialog-warning">Your vote is final and cannot be changed after submission.</p>
            <div class="dialog-actions">
                <button class="button button-quiet" value="cancel">Go back</button>
                <button class="button button-primary" id="confirmVote" value="confirm">Confirm vote</button>
            </div>
        </form>
    </dialog>
</body>
</html>
