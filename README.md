# Ballot — Online Voting System

A role-based voting system built with HTML, CSS, vanilla JavaScript, PHP, and MySQL. Accounts, elections, candidates, participation, ballots, audit entries, and administrator reports use database records.

## Run with XAMPP

1. Put the project in `C:\xampp\htdocs\votting`.
2. Start **Apache** and **MySQL** in the XAMPP Control Panel.
3. Open `http://localhost/phpmyadmin/`, select **Import**, and import the project's `database.sql` file. This creates the `ballot_voting` database, required tables, and an example election with candidates.
4. Open `http://localhost/votting/` and create the first administrator account from this computer. The administrator can then approve new accounts and assign their account categories.

### Page URLs

The application has separate PHP page URLs for the main screens: `overview.php`, `elections.php`, `results-reports.php`, `create-election.php`, `user-management.php`, `audit-log.php`, and `profile-settings.php`. The account pages are `sign-in.php` and `create-account.php`. These pages share `page-shell.php` and the existing JavaScript; database reads and changes continue through the existing PHP API endpoints.

The database connection defaults are for a local XAMPP installation (`127.0.0.1`, database `ballot_voting`, user `root`, empty password). If your MySQL credentials differ, set `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, and `DB_PASSWORD` in the Apache/PHP environment. Do not use the development defaults on a public server.

### Accounts and approvals

The first administrator can be registered only from the local computer, using the administrator option in the signup form. A database unique constraint prevents a second administrator account. Keep the administrator's generated password private; it is stored only as a password hash.

New voter and auditor accounts require administrator approval before sign-in. Administrators have election and account-management privileges; auditors have read-only access to aggregate reports and the audit log; voters can participate only after account approval and separate eligibility verification. From **User management**, the administrator can approve or reject accounts and assign voter, candidate, or auditor categories. When creating an election, the administrator enters a name and title for each candidate. Passwords are validated on the client and server and hashed with PHP's `password_hash()`. Sign-in uses PHP sessions, and data-changing requests require CSRF tokens.

Administrators can update an election's opening and closing dates from its card on the **Overview** page. The closing date must be after the opening date. Updating the schedule does not change the election status or modify ballots already submitted.

Administrators can create multiple elections with separate titles, candidate lists, and voting dates. Election schedules can overlap; each election is opened and managed separately.

Every signed-in user can open **Profile settings** from their profile button to update their display name or sign-in email, and optionally set a new password. The current password must be confirmed before saving any profile changes.

## Prototype limitations

Election creation, opening/closing, account eligibility review, voting, and administrator reports are backed by MySQL. A voter can submit one ballot per election only after an administrator verifies the account. Administrators can view aggregate candidate totals, including live totals; auditors receive read-only reports, with candidate totals hidden until an election is closed. Ballot rows do not contain voter IDs, and reports do not reveal voter selections.

This project is not certified for real elections. Although identity participation records and ballots are stored in separate tables, production elections need independent security and privacy review, stronger operational protections and audit controls, and an anonymity design that addresses timing and infrastructure-level correlation risks.
