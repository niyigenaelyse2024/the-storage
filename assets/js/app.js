(() => {
    "use strict";

    const navigationByRole = {
        voter: [["Overview", "⌂"], ["Elections", "▤"], ["Results & reports", "▥"]],
        candidate: [["Overview", "⌂"], ["Elections", "▤"], ["Results & reports", "▥"]],
        auditor: [["Overview", "⌂"], ["Elections", "▤"], ["Results & reports", "▥"], ["Audit log", "≡"]],
        admin: [["Overview", "⌂"], ["Elections", "▤"], ["Create election", "＋"], ["User management", "♙"], ["Results & reports", "▥"], ["Audit log", "≡"]]
    };
    const pageRoutes = {
        Overview: "overview.php",
        Elections: "elections.php",
        "Results & reports": "results-reports.php",
        "Create election": "create-election.php",
        "User management": "user-management.php",
        "Audit log": "audit-log.php"
    };
    const state = {
        user: null,
        csrfToken: "",
        page: "Sign in",
        elections: [],
        reports: null,
        users: [],
        auditEvents: [],
        accountCreated: false,
        accountEmail: "",
        accountRole: "voter",
        adminAvailable: false,
        pendingVote: null,
        dataError: ""
    };
    const content = document.getElementById("content");
    const navigation = document.getElementById("navigation");
    const dialog = document.getElementById("confirmDialog");
    const initialPage = content.dataset.initialPage || "Sign in";

    function escapeHtml(value) {
        return String(value ?? "").replace(/[&<>"']/g, (character) => ({
            "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
        })[character]);
    }

    async function readResponse(response) {
        let payload;
        try {
            payload = await response.json();
        } catch {
            throw new Error("The server returned an invalid response.");
        }
        if (!response.ok) {
            throw new Error(typeof payload.message === "string" ? payload.message : "The request could not be completed.");
        }
        return payload;
    }

    async function apiGet(url) {
        return readResponse(await fetch(url, {
            credentials: "same-origin",
            headers: { Accept: "application/json" }
        }));
    }

    async function apiPost(url, data) {
        if (!state.csrfToken) {
            throw new Error("Your session expired. Refresh the page and try again.");
        }
        return readResponse(await fetch(url, {
            method: "POST",
            credentials: "same-origin",
            headers: {
                Accept: "application/json",
                "Content-Type": "application/json",
                "X-CSRF-Token": state.csrfToken
            },
            body: JSON.stringify(data)
        }));
    }

    function toast(message) {
        const element = document.createElement("div");
        element.className = "toast";
        element.textContent = message;
        document.getElementById("toastRegion").appendChild(element);
        window.setTimeout(() => element.remove(), 4200);
    }

    function formatDate(value, options = { dateStyle: "medium", timeStyle: "short" }) {
        if (!value) return "Not set";
        const date = new Date(value.replace(" ", "T"));
        return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat(undefined, options).format(date);
    }

    function statusClass(status) {
        return String(status).toLowerCase().replace(/[\s_]+/g, "-");
    }

    function renderNavigation() {
        navigation.innerHTML = (state.user ? navigationByRole[state.user.role] || [] : [])
            .map(([label, icon]) => `<a class="nav-link ${state.page === label ? "active" : ""}" href="${pageRoutes[label]}"${state.page === label ? ' aria-current="page"' : ""}><span class="nav-icon" aria-hidden="true">${icon}</span><span>${escapeHtml(label)}</span></a>`)
            .join("");

        const isSignedIn = Boolean(state.user);
        document.querySelector(".app-shell").classList.toggle("public-page", !isSignedIn);
        document.querySelector(".app-shell").classList.toggle("account-page", !isSignedIn);
        document.getElementById("sessionLabel").textContent = isSignedIn ? "Account signed in" : "Signed out";
        document.getElementById("sessionDetail").textContent = isSignedIn
            ? `Eligibility: ${state.user.eligibilityStatus}`
            : "Sign in to continue";
        document.getElementById("profileName").textContent = isSignedIn
            ? `${state.user.firstName} ${state.user.lastName}`
            : "Guest";
        document.getElementById("profileRole").textContent = isSignedIn
            ? `${state.user.role[0].toUpperCase()}${state.user.role.slice(1)} account`
            : "Not signed in";
        document.getElementById("profileInitials").textContent = isSignedIn
            ? `${state.user.firstName[0] || ""}${state.user.lastName[0] || ""}`.toUpperCase()
            : "?";
        document.getElementById("logoutButton").hidden = !isSignedIn;
        document.querySelector(".create-account-button").hidden = isSignedIn;
        document.querySelector(".create-account-button").textContent = "Create account";
        document.querySelector(".account-return-button").hidden = isSignedIn || state.page === "Sign in";
        document.getElementById("pageTitle").textContent = state.page;
    }

    function goTo(page) {
        if (!state.user && !["Sign in", "Create account"].includes(page)) {
            page = "Sign in";
        }
        state.page = page;
        renderNavigation();
        renderPage();
        document.getElementById("sidebar").classList.remove("open");
        document.getElementById("overlay").classList.remove("visible");
        document.getElementById("menuButton").setAttribute("aria-expanded", "false");
        content.focus({ preventScroll: true });
        if (
            state.user &&
            (page === "User management" && state.user.role === "admin" ||
                page === "Audit log" && ["admin", "auditor"].includes(state.user.role))
        ) {
            loadData();
        }
    }

    function heading(title, copy, extra = "") {
        return `<div class="page-heading"><div><div class="eyebrow">${escapeHtml(state.user?.role || "Ballot")}</div><h1>${title}</h1><p class="heading-copy">${copy}</p></div>${extra}</div>`;
    }

    function alertBox(message) {
        return message ? `<div class="registration-error" role="alert">${escapeHtml(message)}</div>` : "";
    }

    function emptyState(title, message) {
        return `<div class="empty-state"><div class="empty-icon">▤</div><strong>${escapeHtml(title)}</strong>${escapeHtml(message)}</div>`;
    }

    function loginPage() {
        return `<div class="signup-layout"><section class="panel signup-card"><div class="signup-intro"><div class="eyebrow">Ballot account</div><h1>Welcome back</h1><p class="heading-copy">Sign in to view your elections and account information.</p></div>
            <form id="loginForm" novalidate><p class="registration-error" id="loginError" role="alert" hidden></p>
                <div class="form-grid"><div class="form-field full"><label for="loginEmail">Email address</label><input id="loginEmail" name="email" type="email" autocomplete="username" maxlength="254" required></div>
                <div class="form-field full"><label for="loginPassword">Password</label><div class="password-input"><input id="loginPassword" name="password" type="password" autocomplete="current-password" maxlength="72" required><button type="button" class="password-toggle" data-password-target="loginPassword" aria-label="Show password">Show</button></div></div></div>
                <button class="button button-teal account-submit" type="submit">Sign in</button>
            </form><p class="signup-login">New to Ballot? <button type="button" class="text-link" data-page="Create account">Create an account</button></p></section>
            <aside class="signup-aside"><span class="signup-aside-mark" aria-hidden="true">✓</span><span class="banner-tag">Your voice. Your choice.</span><h2>Participation starts here.</h2><p>Sign in to see election information available to your account.</p><div class="signup-promise"><span aria-hidden="true">▣</span><span><strong>Private ballots</strong><small>Individual voter selections are not displayed in reports.</small></span></div></aside></div>`;
    }

    function createAccountPage() {
        const complete = state.accountCreated;
        const accountTypeOptions = `<option value="voter" ${state.accountRole === "voter" ? "selected" : ""}>Voter</option><option value="auditor" ${state.accountRole === "auditor" ? "selected" : ""}>Auditor</option><option value="admin" ${state.accountRole === "admin" ? "selected" : ""} ${state.adminAvailable ? "" : "disabled"}>Administrator${state.adminAvailable ? " — first administrator" : " — already assigned"}</option>`;
        return `<div class="signup-layout"><section class="panel signup-card"><div class="signup-intro"><div class="eyebrow">Join the community</div><h1>${complete ? "Your account is ready." : "Create your account"}</h1><p class="heading-copy">${complete ? `${state.accountRole === "admin" ? "Your administrator account has been created." : "Your account has been created."}` : "Register to take part in elections."}</p></div>
            ${complete
                ? `<div class="account-success" role="status"><span class="account-success-icon" aria-hidden="true">✓</span><h2>Registration successful</h2><p>${state.accountRole === "admin" ? "The first administrator account" : "Your account"} for <strong>${escapeHtml(state.accountEmail)}</strong> ${state.accountRole === "admin" ? "is ready to sign in." : "has been created and is waiting for administrator approval."}</p><button class="button button-primary" type="button" data-page="Sign in">Continue to sign in</button></div>`
                : `<form id="accountForm" novalidate><p class="registration-error" id="registrationError" role="alert" hidden></p>
                    <div class="form-grid">
                        <div class="form-field"><label for="accountFirstName">First name</label><input id="accountFirstName" name="firstName" autocomplete="given-name" maxlength="60" required></div>
                        <div class="form-field"><label for="accountLastName">Last name</label><input id="accountLastName" name="lastName" autocomplete="family-name" maxlength="60" required></div>
                        <div class="form-field full"><label for="accountEmail">Email address</label><input id="accountEmail" name="email" type="email" autocomplete="email" maxlength="254" required></div>
                        <div class="form-field full"><label for="accountType">Account type</label><select id="accountType" name="role">${accountTypeOptions}</select><span class="form-help">${state.adminAvailable ? "The first administrator can be initialized from this computer only. Voter and auditor accounts require approval before sign-in." : "Voter and auditor accounts require approval before sign-in. Administrator access is limited to the existing administrator."}</span></div>
                        <div class="form-field"><label for="accountPassword">Password</label><div class="password-input"><input id="accountPassword" name="password" type="password" autocomplete="new-password" minlength="8" maxlength="72" aria-describedby="passwordHelp passwordStrengthText" required><button type="button" class="password-toggle" data-password-target="accountPassword" aria-label="Show password">Show</button></div><span class="form-help" id="passwordHelp">Use 8–72 characters.</span><div class="password-strength" aria-hidden="true"><span id="passwordStrengthBar"></span></div><span class="form-help" id="passwordStrengthText" aria-live="polite">Password strength: not entered</span></div>
                        <div class="form-field"><label for="accountConfirmPassword">Confirm password</label><div class="password-input"><input id="accountConfirmPassword" name="confirmPassword" type="password" autocomplete="new-password" minlength="8" maxlength="72" required><button type="button" class="password-toggle" data-password-target="accountConfirmPassword" aria-label="Show password">Show</button></div></div>
                    </div>
                    <label class="terms-check"><input id="accountConsent" name="consent" type="checkbox" required><span>I confirm these details are accurate and understand my eligibility may need to be verified.</span></label>
                    <button class="button button-teal account-submit" type="submit">Create account</button>
                </form>`}
            <p class="signup-login">Already registered? <button type="button" class="text-link" data-page="Sign in">Sign in</button></p></section>
            <aside class="signup-aside"><span class="signup-aside-mark" aria-hidden="true">✓</span><span class="banner-tag">A better way to participate</span><h2>Your voice belongs here.</h2><p>Account types and election information are governed by the election system.</p><div class="signup-promise"><span aria-hidden="true">▣</span><span><strong>Privacy matters</strong><small>Your individual vote remains separate from your account record.</small></span></div></aside></div>`;
    }

    function electionCard(election, adminMode = false) {
        const status = election.status;
        const end = formatDate(election.closes_at);
        const editDates = adminMode ? `<button class="button button-quiet button-small" type="button" data-action="edit-election-dates">Edit dates</button>
            <form class="election-date-form" data-election-id="${election.id}" hidden>
                <p class="registration-error" data-election-date-error role="alert" hidden></p>
                <div class="election-date-fields">
                    <div class="form-field"><label>Voting opens<input name="opensAt" type="datetime-local" value="${escapeHtml(String(election.opens_at).replace(" ", "T").slice(0, 16))}" required></label></div>
                    <div class="form-field"><label>Voting closes<input name="closesAt" type="datetime-local" value="${escapeHtml(String(election.closes_at).replace(" ", "T").slice(0, 16))}" required></label></div>
                </div>
                <p class="form-help">Changing dates does not change election status or existing ballots.</p>
                <div class="form-actions"><button class="button button-quiet button-small" type="button" data-action="cancel-election-dates">Cancel</button><button class="button button-teal button-small" type="submit">Save dates</button></div>
            </form>` : "";
        return `<article class="election-card${adminMode ? " election-card-admin" : ""}"><div class="election-symbol">▤</div><div class="election-info"><h3>${escapeHtml(election.title)}</h3><p>${escapeHtml(election.description)} · Closes ${escapeHtml(end)}</p><p>${election.candidateCount ?? election.approved_candidates ?? 0} candidates · ${election.ballotCount ?? election.ballot_count ?? 0} ballots</p></div><span class="status ${statusClass(status)}">${escapeHtml(status)}</span>${adminMode ? `<button class="button ${status === "open" ? "button-danger" : "button-teal"} button-small" data-action="toggle-election" data-election-id="${election.id}" data-next-status="${status === "open" ? "closed" : "open"}">${status === "open" ? "Close" : "Open"}</button>${editDates}` : `<button class="button button-primary button-small" data-action="view-election" data-election-id="${election.id}">View election</button>`}</article>`;
    }

    function overviewPage() {
        if (state.dataError) return `${heading("Dashboard", "Your saved election information.")}${alertBox(state.dataError)}`;
        if (state.user.role === "admin") {
            const summary = state.reports?.summary;
            if (!summary) return `${heading("Dashboard", "Loading database records...")}`;
            return `${heading("Election overview", "Summary generated from saved voter, election, and ballot records.", '<button class="button button-primary button-small" data-page="Results & reports">View reports</button>')}
                <div class="welcome-banner"><span class="banner-tag">Database overview</span><h2>Welcome, ${escapeHtml(state.user.firstName)}.</h2><p>These figures come from the voting database. Individual ballot selections are not shown.</p></div>
                <div class="stats-grid">${stat("Registered voters", summary.registered_voters, "♙", `${summary.verified_voters} verified`)}${stat("Elections", summary.election_count, "▤", `${summary.active_elections} currently open`)}${stat("Ballots recorded", summary.ballot_count, "✓", "From the ballots table")}${stat("Elections needing setup", state.reports.elections.filter((e) => e.status === "draft").length, "◷", "Draft elections")}</div>
                <div class="section-row"><h2>Elections in the database</h2><button class="text-link" data-page="Elections">Manage elections →</button></div>
                ${state.reports.elections.length ? `<div class="election-list">${state.reports.elections.map((e) => electionCard(e, true)).join("")}</div>` : emptyState("No elections yet", "Create an election to add it to the database.")}`;
        }
        if (state.user.role === "auditor") {
            const summary = state.reports?.summary;
            if (!summary) return `${heading("Auditor dashboard", "Loading read-only election oversight data...")}`;
            return `${heading("Auditor dashboard", "Read-only oversight of elections and aggregate voting activity.", '<button class="button button-primary button-small" data-page="Results & reports">View reports</button>')}
                <div class="welcome-banner"><span class="banner-tag">Read-only oversight</span><h2>Welcome, ${escapeHtml(state.user.firstName)}.</h2><p>Review election status and aggregate results without changing elections, accounts, or ballots.</p></div>
                <div class="stats-grid">${stat("Elections", summary.election_count, "▤", `${summary.active_elections} currently open`)}${stat("Ballots recorded", summary.ballot_count, "✓", "Aggregate count only")}${stat("Registered voters", summary.registered_voters, "♙", "Count only; no account details")}${stat("Audit log", "Available", "≡", "Read-only event history")}</div>
                <div class="section-row"><h2>Elections under review</h2><button class="text-link" data-page="Audit log">View audit log →</button></div>
                ${state.reports.elections.length ? `<div class="election-list">${state.reports.elections.map((e) => electionCard(e)).join("")}</div>` : emptyState("No elections yet", "Election records will appear here.")}`;
        }
        const total = state.elections.length;
        const open = state.elections.filter((e) => isCurrentlyOpen(e)).length;
        const voted = state.elections.filter((e) => e.hasVoted).length;
        return `${heading(`Welcome, ${escapeHtml(state.user.firstName)}`, "Your dashboard is populated from your account and saved election records.", '<span class="date-pill">Account: ' + escapeHtml(state.user.eligibilityStatus) + "</span>")}
            ${state.user.role === "voter" && state.user.eligibilityStatus !== "verified" ? `<div class="info-strip"><span class="info-icon">ⓘ</span><span>Your voter account is <strong>${escapeHtml(state.user.eligibilityStatus)}.</strong> An administrator must verify your eligibility before you can cast a ballot.</span></div>` : ""}
            <div class="stats-grid">${stat("Elections", total, "▤", "Loaded from the database")}${stat("Currently open", open, "◉", "Based on saved election dates")}${stat("Your participation", voted, "✓", "Recorded election participation")}${stat("Account eligibility", escapeHtml(state.user.eligibilityStatus), "♙", escapeHtml(state.user.role))}</div>
            <div class="section-row"><h2>Available elections</h2><button class="text-link" data-page="Elections">View all →</button></div>
            ${state.elections.length ? `<div class="election-list">${state.elections.slice(0, 4).map((e) => electionCard(e)).join("")}</div>` : emptyState("No elections available", "Elections will appear here after they are added to the database.")}`;
    }

    function isCurrentlyOpen(election) {
        const now = Date.now();
        const opens = new Date(String(election.opens_at).replace(" ", "T")).getTime();
        const closes = new Date(String(election.closes_at).replace(" ", "T")).getTime();
        return election.status === "open" && opens <= now && closes > now;
    }

    function stat(label, value, icon, foot) {
        return `<article class="stat-card"><div class="stat-top"><span>${label}</span><span class="stat-icon" aria-hidden="true">${icon}</span></div><div class="stat-value">${value}</div><div class="stat-foot">${foot}</div></article>`;
    }

    function electionsPage() {
        if (state.dataError) return `${heading("Elections", "Election information is loaded from the database.")}${alertBox(state.dataError)}`;
        if (!state.elections.length) return `${heading("Elections", "Review election details and current status.")}${emptyState("No elections in the database", "An administrator can create an election from the Create election page.")}`;
        return `${heading("Elections", "Election information and approved candidates from the database.")}
            ${state.elections.map((election) => `<section class="panel election-detail" id="election-${election.id}"><div class="panel-heading"><div><h2>${escapeHtml(election.title)}</h2><div class="panel-subtitle">${escapeHtml(election.description)}</div></div><span class="status ${statusClass(election.status)}">${escapeHtml(election.status)}</span></div>
                <p class="heading-copy">Voting period: ${escapeHtml(formatDate(election.opens_at))} – ${escapeHtml(formatDate(election.closes_at))}</p>
                <div class="section-row"><h2>Candidates</h2><span class="form-help">${election.candidates.length} approved or pending candidates</span></div>
                ${election.candidates.length ? `<div class="candidate-grid">${election.candidates.map((candidate) => `<article class="candidate-card"><div class="candidate-header"><span class="candidate-avatar">${escapeHtml(initials(candidate.name))}</span><div><h3>${escapeHtml(candidate.name)}</h3><span class="candidate-role">${escapeHtml(candidate.position)}</span></div></div><p>${escapeHtml(candidate.statement)}</p><div class="form-help">${escapeHtml(candidate.affiliation)}</div>${candidate.status !== "approved" ? `<span class="status status-${escapeHtml(candidate.status)}">${escapeHtml(candidate.status)}</span>` : ""}${election.canVote && candidate.status === "approved" ? `<button class="button button-quiet button-small candidate-select" data-action="select-candidate" data-election-id="${election.id}" data-candidate-id="${candidate.id}" data-candidate-name="${escapeHtml(candidate.name)}">Select candidate</button>` : ""}</article>`).join("")}</div>` : emptyState("No approved candidates", "Approved candidates will appear here.")}
                <div class="vote-progress"><span>Ballots recorded</span><strong>${election.ballotCount}</strong></div>
                ${election.hasVoted ? '<div class="info-strip"><span class="info-icon">✓</span><span>Your participation is recorded. Your selected candidate is not linked to your voter account.</span></div>' : ""}
                ${election.results.length ? `<div class="section-row"><h2>Published results</h2></div>${resultsList(election.results)}` : ""}
            </section>`).join("")}`;
    }

    function initials(name) {
        return String(name).trim().split(/\s+/).slice(0, 2).map((part) => part[0] || "").join("").toUpperCase();
    }

    function resultsList(results) {
        const total = results.reduce((sum, item) => sum + item.votes, 0);
        if (total === 0) return emptyState("No ballots recorded", "No votes were found for this election.");
        return `<div class="results-bar">${results.map((result) => {
            const percent = Math.round(result.votes * 100 / total);
            return `<div class="result-row"><span>${escapeHtml(result.name)}</span><div class="result-track"><span style="width:${percent}%"></span></div><span class="result-value">${result.votes} (${percent}%)</span></div>`;
        }).join("")}</div>`;
    }

    function reportsPage() {
        const reports = state.reports;
        if (!reports) return `${heading("Results & reports", "Aggregate results from saved ballots.")}${alertBox(state.dataError || "Loading reports...")}`;
        const summary = reports.summary;
        return `${heading("Results & reports", "Election totals and candidate results calculated from the ballots stored in the database.", '<button class="button button-quiet button-small" data-action="refresh-reports">Refresh report</button>')}
            <div class="info-strip"><span class="info-icon">ⓘ</span><span>Reports contain aggregate counts only. No voter names, email addresses, or links to individual selections are included.</span></div>
            <div class="stats-grid">${stat("Registered voters", summary.registered_voters, "♙", `${summary.verified_voters} eligibility verified`)}${stat("Total ballots", summary.ballot_count, "✓", "Counted from recorded ballots")}${stat("Elections", summary.election_count, "▤", `${summary.active_elections} currently open`)}${stat("Participation records", reports.elections.reduce((sum, e) => sum + e.participation_count, 0), "◉", "Identity kept separately from ballots")}</div>
            ${reports.elections.length ? reports.elections.map((election) => `<section class="panel report-card"><div class="panel-heading"><div><h2>${escapeHtml(election.title)}</h2><div class="panel-subtitle">${escapeHtml(election.description)}</div></div><span class="status ${statusClass(election.status)}">${escapeHtml(election.status)}</span></div>
                <div class="stats-grid report-stats">${stat("Ballots", election.ballot_count, "✓", "Stored votes")}${stat("Participation", election.participation_count, "♙", "Eligible voters who participated")}${stat("Approved candidates", election.approved_candidates, "♧", "Candidates on this ballot")}${stat("Pending candidates", election.pending_candidates, "◷", "Awaiting review")}</div>
                ${election.status === "closed" || state.user.role === "admin" ? `<div class="section-row"><h2>${election.status === "closed" ? "Election results" : "Live aggregate tally"}</h2></div>${resultsList(election.results)}` : '<div class="info-strip"><span class="info-icon">◷</span><span>Candidate-level totals are hidden until this election is closed.</span></div>'}</section>`).join("") : emptyState("No report data", "Reports will appear after elections are created.")}`;
    }

    function votersPage() {
        return `${heading("User management", "Approve new accounts and assign an account category. Only one administrator account is permitted.")}
            ${state.users.length ? `<section class="panel"><div class="table-wrap"><table><thead><tr><th>USER</th><th>EMAIL</th><th>CREATED</th><th>ACCOUNT CATEGORY</th><th>APPROVAL</th><th>VOTER ELIGIBILITY</th></tr></thead><tbody>${state.users.map((user) => {
                const isAdmin = user.role === "admin";
                return `<tr><td><div class="table-person"><span class="table-avatar">${escapeHtml(initials(user.first_name + " " + user.last_name))}</span><strong>${escapeHtml(user.first_name)} ${escapeHtml(user.last_name)}</strong></div></td><td>${escapeHtml(user.email)}</td><td>${escapeHtml(formatDate(user.created_at))}</td>
                    <td>${isAdmin
                        ? '<span class="status status-approved">Administrator</span>'
                        : `<div class="table-actions"><select aria-label="Account category for ${escapeHtml(user.email)}" id="role-${user.id}"><option value="voter" ${user.role === "voter" ? "selected" : ""}>Voter</option><option value="candidate" ${user.role === "candidate" ? "selected" : ""}>Candidate</option><option value="auditor" ${user.role === "auditor" ? "selected" : ""}>Auditor</option></select><button class="button button-quiet button-small" data-action="set-role" data-user-id="${user.id}">Save</button></div>`}
                    </td><td><span class="status status-${escapeHtml(user.approval_status)}">${escapeHtml(user.approval_status)}</span>${!isAdmin && user.approval_status !== "approved" ? `<div class="table-actions approval-actions"><button class="button button-teal button-small" data-action="approve-account" data-user-id="${user.id}" data-status="approved">Approve</button>${user.approval_status === "pending" ? `<button class="button button-danger button-small" data-action="approve-account" data-user-id="${user.id}" data-status="rejected">Reject</button>` : ""}</div>` : ""}</td>
                    <td>${user.role === "voter" && user.approval_status === "approved" ? `<span class="status status-${escapeHtml(user.eligibility_status)}">${escapeHtml(user.eligibility_status)}</span><div class="table-actions"><button class="button button-quiet button-small" data-action="verify-voter" data-user-id="${user.id}" data-status="${user.eligibility_status === "verified" ? "pending" : "verified"}">${user.eligibility_status === "verified" ? "Unverify" : "Verify"}</button></div>` : "—"}</td></tr>`;
            }).join("")}</tbody></table></div><div class="info-strip"><span class="info-icon">ⓘ</span><span>Approve an account before its user can sign in. Voter eligibility is a separate verification step. Candidate, auditor, and voter categories never grant administrator access.</span></div></section>` : emptyState("No user accounts", "New registrations will appear here.")}`;
    }

    function auditPage() {
        return `${heading("Audit log", "Administrative actions from the database. Voting selections are never written to this log.")}
            ${state.auditEvents.length ? `<section class="panel audit-log-panel"><div class="activity-list audit-log-list">${state.auditEvents.map((event) => `<div class="activity-item"><span class="activity-dot"></span><div><strong>${escapeHtml(event.action.replaceAll("_", " "))}</strong><small>${escapeHtml(event.details)} · ${escapeHtml(event.first_name ? `${event.first_name} ${event.last_name}` : "System")} · ${escapeHtml(formatDate(event.created_at))}</small></div></div>`).join("")}</div></section>` : emptyState("No audit events", "Administrative changes will be recorded here.")}`;
    }

    function createElectionPage() {
        return `${heading("Create election", "Create a separate election with its own title, candidates, and voting dates. Different elections can run at the same time.")}
            <section class="panel"><form id="electionForm"><p class="registration-error" id="electionError" role="alert" hidden></p>
                <div class="form-grid"><div class="form-field full"><label for="electionTitle">Election title</label><input id="electionTitle" name="title" maxlength="160" required></div>
                <div class="form-field full"><label for="electionDescription">Description</label><textarea id="electionDescription" name="description" maxlength="5000" required></textarea></div>
                <div class="form-field"><label for="electionOpens">Voting opens</label><input id="electionOpens" name="opensAt" type="datetime-local" required></div>
                <div class="form-field"><label for="electionCloses">Voting closes</label><input id="electionCloses" name="closesAt" type="datetime-local" required></div>
                <div class="form-field full"><span class="form-field-label">Candidates</span><div id="candidateList" class="candidate-input-list">${candidateEntry()}${candidateEntry()}</div><button class="button button-quiet button-small" type="button" data-action="add-candidate">Add another candidate</button><span class="form-help">Add between 2 and 20 candidates. Each candidate needs a unique name and a title. The election is created as a draft. You can create and open other elections with overlapping voting dates.</span></div></div>
                <div class="form-actions"><button class="button button-teal" type="submit">Save election as draft</button></div>
            </form></section>`;
    }

    function candidateEntry() {
        return `<div class="candidate-input-row"><div class="form-field"><label>Candidate name<input name="candidateName" maxlength="120" required></label></div><div class="form-field"><label>Title<input name="candidateTitle" maxlength="120" placeholder="e.g. Community representative" required></label></div><button class="button button-quiet button-small" type="button" data-action="remove-candidate" aria-label="Remove candidate" disabled>Remove</button></div>`;
    }

    function renderPage() {
        if (!state.user) {
            content.innerHTML = state.page === "Create account" ? createAccountPage() : loginPage();
        } else if (state.page === "Overview") {
            content.innerHTML = overviewPage();
        } else if (state.page === "Elections") {
            content.innerHTML = electionsPage();
        } else if (state.page === "Results & reports") {
            content.innerHTML = reportsPage();
        } else if (state.page === "User management" && state.user.role === "admin") {
            content.innerHTML = votersPage();
        } else if (state.page === "Audit log" && ["admin", "auditor"].includes(state.user.role)) {
            content.innerHTML = auditPage();
        } else if (state.page === "Create election" && state.user.role === "admin") {
            content.innerHTML = createElectionPage();
        } else if (state.page === "Profile settings") {
            content.innerHTML = profileSettingsPage();
        } else {
            state.page = "Overview";
            content.innerHTML = overviewPage();
        }
        document.getElementById("pageTitle").textContent = state.page;
    }

    function profileSettingsPage() {
        return `${heading("Profile settings", "Update the name and email address used by your account. Enter your current password to save changes.")}
            <section class="panel profile-settings-panel"><form id="profileForm" novalidate><p class="registration-error" id="profileError" role="alert" hidden></p>
                <div class="section-row"><h2>Account details</h2><span class="status status-approved">${escapeHtml(state.user.role)}</span></div>
                <div class="form-grid">
                    <div class="form-field"><label for="profileFirstName">First name</label><input id="profileFirstName" name="firstName" autocomplete="given-name" maxlength="60" value="${escapeHtml(state.user.firstName)}" required></div>
                    <div class="form-field"><label for="profileLastName">Last name</label><input id="profileLastName" name="lastName" autocomplete="family-name" maxlength="60" value="${escapeHtml(state.user.lastName)}" required></div>
                    <div class="form-field full"><label for="profileEmail">Username / email address</label><input id="profileEmail" name="email" type="email" autocomplete="email" maxlength="254" value="${escapeHtml(state.user.email)}" required><span class="form-help">Use this email address as your username when signing in.</span></div>
                </div>
                <div class="profile-password-section"><h2>Change password</h2><p class="heading-copy">Leave the new password blank to keep your current password.</p>
                    <div class="form-grid profile-password-grid">
                        <div class="form-field"><label for="profileNewPassword">New password</label><input id="profileNewPassword" name="newPassword" type="password" autocomplete="new-password" minlength="8" maxlength="72"></div>
                        <div class="form-field"><label for="profileConfirmPassword">Confirm new password</label><input id="profileConfirmPassword" name="confirmNewPassword" type="password" autocomplete="new-password" minlength="8" maxlength="72"></div>
                    </div>
                </div>
                <div class="form-field profile-current-password"><label for="profileCurrentPassword">Current password <span aria-hidden="true">*</span></label><input id="profileCurrentPassword" name="currentPassword" type="password" autocomplete="current-password" maxlength="72" required><span class="form-help">Required to confirm profile changes.</span></div>
                <div class="form-actions"><button class="button button-teal" type="submit">Save profile changes</button></div>
            </form></section>`;
    }

    async function loadData() {
        state.dataError = "";
        try {
            const electionData = await apiGet("api/elections.php");
            state.elections = electionData.elections;
            if (["admin", "auditor"].includes(state.user?.role)) {
                state.reports = await apiGet("api/admin.php?view=reports");
            } else {
                state.reports = null;
            }
            if (state.page === "User management" && state.user?.role === "admin") {
                state.users = (await apiGet("api/admin.php?view=users")).users;
            }
            if (state.page === "Audit log" && ["admin", "auditor"].includes(state.user?.role)) {
                state.auditEvents = (await apiGet("api/admin.php?view=audit")).events;
            }
        } catch (error) {
            state.dataError = error.message;
        }
        renderNavigation();
        renderPage();
    }

    async function refreshSession() {
        try {
            const session = await apiGet("api/auth.php");
            state.csrfToken = session.csrfToken;
            state.user = session.user;
            state.adminAvailable = session.adminAvailable;
            if (state.user) {
                state.page = ["Sign in", "Create account"].includes(initialPage) ? "Overview" : initialPage;
                await loadData();
            } else {
                state.page = initialPage === "Create account" ? "Create account" : "Sign in";
                renderNavigation();
                renderPage();
            }
        } catch (error) {
            state.user = null;
            state.dataError = error.message;
            renderNavigation();
            renderPage();
        }
    }

    async function showElection(id) {
        const panel = document.getElementById(`election-${id}`);
        if (panel) {
            panel.scrollIntoView({ behavior: "smooth", block: "start" });
            return;
        }
        goTo("Elections");
        await new Promise((resolve) => window.setTimeout(resolve, 0));
        document.getElementById(`election-${id}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
    }

    async function handleAction(button) {
        if (button.dataset.action === "logout") {
            button.disabled = true;
            try {
                await apiPost("api/auth.php", { action: "logout" });
                state.user = null;
                state.csrfToken = "";
                state.reports = null;
                state.elections = [];
                state.users = [];
                state.auditEvents = [];
                const session = await apiGet("api/auth.php");
                state.csrfToken = session.csrfToken;
                state.adminAvailable = session.adminAvailable;
                button.disabled = false;
                state.page = "Sign in";
                renderNavigation();
                renderPage();
                toast("You have been signed out.");
            } catch (error) {
                toast(error.message);
                button.disabled = false;
            }
            return;
        }
        if (button.dataset.action === "view-election") {
            await showElection(button.dataset.electionId);
            return;
        }
        if (button.dataset.action === "approve-account") {
            try {
                await apiPost("api/admin.php", {
                    action: "set-account-status",
                    userId: Number(button.dataset.userId),
                    status: button.dataset.status
                });
                await loadData();
                toast(`Account ${button.dataset.status}.`);
            } catch (error) {
                toast(error.message);
            }
            return;
        }
        if (button.dataset.action === "set-role") {
            const role = document.getElementById(`role-${button.dataset.userId}`).value;
            try {
                await apiPost("api/admin.php", {
                    action: "set-role",
                    userId: Number(button.dataset.userId),
                    role
                });
                await loadData();
                toast("Account category updated.");
            } catch (error) {
                toast(error.message);
            }
            return;
        }
        if (button.dataset.action === "select-candidate") {
            state.pendingVote = {
                electionId: Number(button.dataset.electionId),
                candidateId: Number(button.dataset.candidateId),
                candidateName: button.dataset.candidateName
            };
            document.getElementById("dialogChoice").textContent = `Your selection: ${state.pendingVote.candidateName}`;
            dialog.showModal();
            return;
        }
        if (button.dataset.action === "toggle-election") {
            const nextStatus = button.dataset.nextStatus;
            if (!window.confirm(`${nextStatus === "open" ? "Open" : "Close"} this election?`)) return;
            try {
                await apiPost("api/admin.php", {
                    action: "set-election-status",
                    electionId: Number(button.dataset.electionId),
                    status: nextStatus
                });
                await loadData();
                toast(`Election ${nextStatus}.`);
            } catch (error) {
                toast(error.message);
            }
            return;
        }
        if (button.dataset.action === "edit-election-dates") {
            const form = button.closest(".election-card").querySelector(".election-date-form");
            form.hidden = false;
            form.elements.opensAt.focus();
            return;
        }
        if (button.dataset.action === "cancel-election-dates") {
            button.closest(".election-date-form").hidden = true;
            return;
        }
        if (button.dataset.action === "verify-voter") {
            try {
                await apiPost("api/admin.php", {
                    action: "set-eligibility",
                    userId: Number(button.dataset.userId),
                    status: button.dataset.status
                });
                await loadData();
                toast("Voter eligibility updated.");
            } catch (error) {
                toast(error.message);
            }
            return;
        }
        if (button.dataset.action === "refresh-reports") {
            await loadData();
            return;
        }
        if (button.dataset.action === "add-candidate") {
            const list = document.getElementById("candidateList");
            if (list.children.length >= 20) return;
            list.insertAdjacentHTML("beforeend", candidateEntry());
            updateCandidateControls();
            return;
        }
        if (button.dataset.action === "remove-candidate") {
            const list = document.getElementById("candidateList");
            if (list.children.length <= 2) return;
            button.closest(".candidate-input-row").remove();
            updateCandidateControls();
        }
    }

    function updateCandidateControls() {
        const list = document.getElementById("candidateList");
        if (!list) return;
        const removeButtons = list.querySelectorAll('[data-action="remove-candidate"]');
        removeButtons.forEach((button) => { button.disabled = removeButtons.length <= 2; });
        const addButton = document.querySelector('[data-action="add-candidate"]');
        if (addButton) addButton.disabled = list.children.length >= 20;
    }

    async function submitRegistration(form) {
        const password = form.elements.password;
        const confirmation = form.elements.confirmPassword;
        confirmation.setCustomValidity(password.value === confirmation.value ? "" : "Passwords do not match.");
        if (!form.reportValidity()) return;

        const submit = form.querySelector('[type="submit"]');
        const error = document.getElementById("registrationError");
        submit.disabled = true;
        submit.textContent = "Creating account...";
        error.hidden = true;
        try {
            const result = await apiPost("api/register.php", {
                firstName: form.elements.firstName.value,
                lastName: form.elements.lastName.value,
                email: form.elements.email.value,
                role: form.elements.role.value,
                password: password.value,
                consentConfirmed: form.elements.consent.checked
            });
            state.accountCreated = true;
            state.accountEmail = result.email;
            state.accountRole = result.role;
            if (result.role === "admin") state.adminAvailable = false;
            renderPage();
            content.focus({ preventScroll: true });
        } catch (exception) {
            error.textContent = exception instanceof TypeError
                ? "Could not connect to registration. Check that Apache and MySQL are running."
                : exception.message;
            error.hidden = false;
            submit.disabled = false;
            submit.textContent = "Create account";
        }
    }

    async function submitLogin(form) {
        if (!form.reportValidity()) return;
        const submit = form.querySelector('[type="submit"]');
        const error = document.getElementById("loginError");
        submit.disabled = true;
        submit.textContent = "Signing in...";
        error.hidden = true;
        try {
            const result = await apiPost("api/auth.php", {
                action: "login",
                email: form.elements.email.value,
                password: form.elements.password.value
            });
            state.user = result.user;
            state.csrfToken = result.csrfToken;
            state.page = "Overview";
            await loadData();
        } catch (exception) {
            error.textContent = exception.message;
            error.hidden = false;
            submit.disabled = false;
            submit.textContent = "Sign in";
        }
    }

    async function submitVote() {
        if (!state.pendingVote) return;
        const confirmButton = document.getElementById("confirmVote");
        confirmButton.disabled = true;
        try {
            const result = await apiPost("api/vote.php", state.pendingVote);
            state.pendingVote = null;
            dialog.close();
            await loadData();
            toast(result.message);
        } catch (error) {
            toast(error.message);
            confirmButton.disabled = false;
        }
    }

    document.addEventListener("click", (event) => {
        const target = event.target.closest("button");
        if (!target) return;
        if (target.dataset.page) {
            if (target.dataset.page === "Create account") {
                state.accountCreated = false;
                state.accountEmail = "";
            }
            goTo(target.dataset.page);
            return;
        }
        if (target.dataset.passwordTarget) {
            const password = document.getElementById(target.dataset.passwordTarget);
            const show = password.type === "password";
            password.type = show ? "text" : "password";
            target.textContent = show ? "Hide" : "Show";
            target.setAttribute("aria-label", `${show ? "Hide" : "Show"} password`);
            return;
        }
        if (target.dataset.action) handleAction(target);
    });

    document.addEventListener("submit", (event) => {
        if (event.target.id === "accountForm") {
            event.preventDefault();
            submitRegistration(event.target);
        } else if (event.target.id === "loginForm") {
            event.preventDefault();
            submitLogin(event.target);
        } else if (event.target.id === "electionForm") {
            event.preventDefault();
            submitElection(event.target);
        } else if (event.target.id === "profileForm") {
            event.preventDefault();
            submitProfile(event.target);
        } else if (event.target.matches(".election-date-form")) {
            event.preventDefault();
            submitElectionDates(event.target);
        }
    });

    async function submitElectionDates(form) {
        if (!form.reportValidity()) return;

        const submit = form.querySelector('[type="submit"]');
        const error = form.querySelector("[data-election-date-error]");
        submit.disabled = true;
        error.hidden = true;
        try {
            const result = await apiPost("api/admin.php", {
                action: "update-election-dates",
                electionId: Number(form.dataset.electionId),
                opensAt: form.elements.opensAt.value,
                closesAt: form.elements.closesAt.value
            });
            await loadData();
            toast(result.message);
        } catch (exception) {
            error.textContent = exception.message;
            error.hidden = false;
            submit.disabled = false;
        }
    }

    async function submitProfile(form) {
        const newPassword = form.elements.newPassword;
        const confirmation = form.elements.confirmNewPassword;
        confirmation.setCustomValidity(
            newPassword.value === confirmation.value ? "" : "New passwords do not match."
        );
        if (!form.reportValidity()) return;

        const submit = form.querySelector('[type="submit"]');
        const error = document.getElementById("profileError");
        submit.disabled = true;
        submit.textContent = "Saving changes...";
        error.hidden = true;
        try {
            const result = await apiPost("api/auth.php", {
                action: "update-profile",
                firstName: form.elements.firstName.value,
                lastName: form.elements.lastName.value,
                email: form.elements.email.value,
                currentPassword: form.elements.currentPassword.value,
                newPassword: newPassword.value,
                confirmNewPassword: confirmation.value
            });
            state.user = result.user;
            renderNavigation();
            renderPage();
            toast(result.message);
        } catch (exception) {
            error.textContent = exception.message;
            error.hidden = false;
            submit.disabled = false;
            submit.textContent = "Save profile changes";
        }
    }

    async function submitElection(form) {
        if (!form.reportValidity()) return;
        const error = document.getElementById("electionError");
        const submit = form.querySelector('[type="submit"]');
        submit.disabled = true;
        error.hidden = true;
        try {
            const candidates = Array.from(form.querySelectorAll(".candidate-input-row"), (row) => ({
                name: row.querySelector('[name="candidateName"]').value.trim(),
                title: row.querySelector('[name="candidateTitle"]').value.trim()
            }));
            if (candidates.length < 2 || candidates.length > 20) {
                throw new Error("Add between 2 and 20 candidates.");
            }
            await apiPost("api/admin.php", {
                action: "create-election",
                title: form.elements.title.value,
                description: form.elements.description.value,
                opensAt: form.elements.opensAt.value,
                closesAt: form.elements.closesAt.value,
                candidates
            });
            await loadData();
            toast("Election saved as a draft.");
        } catch (exception) {
            error.textContent = exception.message;
            error.hidden = false;
            submit.disabled = false;
        }
    }

    document.getElementById("confirmForm").addEventListener("submit", (event) => {
        if (event.submitter?.value === "confirm") {
            event.preventDefault();
            submitVote();
        } else {
            state.pendingVote = null;
        }
    });

    document.getElementById("menuButton").addEventListener("click", () => {
        const sidebar = document.getElementById("sidebar");
        const open = !sidebar.classList.contains("open");
        sidebar.classList.toggle("open", open);
        document.getElementById("overlay").classList.toggle("visible", open);
        document.getElementById("menuButton").setAttribute("aria-expanded", String(open));
    });

    document.getElementById("overlay").addEventListener("click", () => {
        document.getElementById("sidebar").classList.remove("open");
        document.getElementById("overlay").classList.remove("visible");
        document.getElementById("menuButton").setAttribute("aria-expanded", "false");
    });

    document.addEventListener("input", (event) => {
        if (!["accountPassword", "accountConfirmPassword"].includes(event.target.id)) return;
        const form = document.getElementById("accountForm");
        if (!form) return;
        const password = form.elements.password;
        form.elements.confirmPassword.setCustomValidity(
            password.value === form.elements.confirmPassword.value ? "" : "Passwords do not match."
        );
        const score = [
            password.value.length >= 8,
            password.value.length >= 12,
            /[a-z]/.test(password.value) && /[A-Z]/.test(password.value),
            /\d/.test(password.value),
            /[^A-Za-z0-9]/.test(password.value)
        ].filter(Boolean).length;
        const strength = password.value.length === 0 ? 0 : score <= 2 ? 1 : score <= 3 ? 2 : 3;
        const labels = ["not entered", "weak", "fair", "strong"];
        document.getElementById("passwordStrengthBar").dataset.strength = String(strength);
        document.getElementById("passwordStrengthText").textContent = `Password strength: ${labels[strength]}`;
    });

    async function initialize() {
        renderNavigation();
        await refreshSession();
    }

    initialize();
})();
