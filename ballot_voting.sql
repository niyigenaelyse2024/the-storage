-- phpMyAdmin SQL Dump
-- version 5.2.1
-- https://www.phpmyadmin.net/
--
-- Host: 127.0.0.1
-- Generation Time: Nov 15, 2026 at 01:21 PM
-- Server version: 10.4.32-MariaDB
-- PHP Version: 8.2.12

SET SQL_MODE = "NO_AUTO_VALUE_ON_ZERO";
START TRANSACTION;
SET time_zone = "+00:00";


/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;
/*!40101 SET @OLD_CHARACTER_SET_RESULTS=@@CHARACTER_SET_RESULTS */;
/*!40101 SET @OLD_COLLATION_CONNECTION=@@COLLATION_CONNECTION */;
/*!40101 SET NAMES utf8mb4 */;

--
-- Database: `ballot_voting`
--

-- --------------------------------------------------------

--
-- Table structure for table `audit_log`
--

CREATE TABLE `audit_log` (
  `id` bigint(20) UNSIGNED NOT NULL,
  `actor_id` bigint(20) UNSIGNED DEFAULT NULL,
  `action` varchar(100) NOT NULL,
  `details` varchar(500) NOT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Dumping data for table `audit_log`
--

INSERT INTO `audit_log` (`id`, `actor_id`, `action`, `details`, `created_at`) VALUES
(2, NULL, 'election_created', 'Created election 3.', '2026-11-05 12:13:15'),
(3, NULL, 'election_status_updated', 'Updated election 3 status to open.', '2026-11-05 12:13:15'),
(4, NULL, 'election_created', 'Created election 4.', '2026-11-05 12:15:45'),
(5, NULL, 'election_status_updated', 'Updated election 4 status to open.', '2026-11-05 12:15:45'),
(6, NULL, 'election_created', 'Created election 5.', '2026-11-05 12:37:49'),
(7, NULL, 'election_status_updated', 'Updated election 5 status to open.', '2026-11-05 12:37:49'),
(8, 17, 'user_account_approved', 'Set account 18 to approved.', '2026-11-05 13:13:21'),
(9, 17, 'user_account_category_updated', 'Updated account 18 category to candidate.', '2026-11-05 13:13:21'),
(10, 17, 'user_account_approved', 'Set account 19 to approved.', '2026-11-05 13:36:46'),
(12, 17, 'user_account_approved', 'Set account 21 to approved.', '2026-11-05 13:46:51'),
(13, 17, 'user_account_approved', 'Set account 20 to approved.', '2026-11-05 14:03:14'),
(16, 17, 'user_account_approved', 'Set account 23 to approved.', '2026-11-05 14:17:52'),
(18, 17, 'profile_updated', 'Updated account profile.', '2026-11-05 14:21:06'),
(19, 17, 'election_created', 'Created election 7.', '2026-11-05 21:41:02'),
(20, 17, 'user_account_approved', 'Set account 24 to approved.', '2026-11-05 21:48:05'),
(21, 17, 'user_account_category_updated', 'Updated account 24 category to auditor.', '2026-11-05 21:48:24'),
(22, 17, 'election_status_updated', 'Updated election 7 status to open.', '2026-11-05 22:02:46'),
(23, 17, 'election_dates_updated', 'Updated election 7 voting dates.', '2026-11-05 22:05:12'),
(24, 17, 'election_created', 'Created election 8.', '2026-11-06 06:37:49');

-- --------------------------------------------------------

--
-- Table structure for table `ballots`
--

CREATE TABLE `ballots` (
  `id` bigint(20) UNSIGNED NOT NULL,
  `election_id` bigint(20) UNSIGNED NOT NULL,
  `candidate_id` bigint(20) UNSIGNED NOT NULL,
  `recorded_at` timestamp NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `candidates`
--

CREATE TABLE `candidates` (
  `id` bigint(20) UNSIGNED NOT NULL,
  `election_id` bigint(20) UNSIGNED NOT NULL,
  `name` varchar(120) NOT NULL,
  `position` varchar(120) NOT NULL DEFAULT 'Candidate',
  `affiliation` varchar(120) NOT NULL DEFAULT 'Independent',
  `statement` text NOT NULL,
  `status` enum('pending','approved','rejected') NOT NULL DEFAULT 'pending',
  `created_at` timestamp NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Dumping data for table `candidates`
--

INSERT INTO `candidates` (`id`, `election_id`, `name`, `position`, `affiliation`, `statement`, `status`, `created_at`) VALUES
(1, 1, 'Amara Okafor', 'Community advocate', 'Independent', 'Focused on accessible services, stronger community connections, and transparent local decision-making.', 'approved', '2026-11-05 11:32:42'),
(2, 1, 'Daniel Chen', 'Educator and volunteer', 'Forward Together', 'Committed to practical solutions, inclusive programs, and responsible stewardship of community resources.', 'approved', '2026-11-05 11:32:42'),
(3, 1, 'Sofia Martinez', 'Small business owner', 'Community First', 'Working toward a thriving local economy, opportunity for everyone, and a community that listens.', 'approved', '2026-11-05 11:32:42'),
(14, 7, 'Aline', 'teamleader', 'Independent', 'Candidate information to be provided.', 'approved', '2026-11-05 21:41:02'),
(15, 7, 'Alice', 'teamleader', 'Independent', 'Candidate information to be provided.', 'approved', '2026-11-05 21:41:02'),
(16, 8, 'tttddss', 'leadder of team', 'Independent', 'Candidate information to be provided.', 'approved', '2026-11-06 06:37:49'),
(17, 8, 'sdddd', 'leader team', 'Independent', 'Candidate information to be provided.', 'approved', '2026-11-06 06:37:49');

-- --------------------------------------------------------

--
-- Table structure for table `elections`
--

CREATE TABLE `elections` (
  `id` bigint(20) UNSIGNED NOT NULL,
  `title` varchar(160) NOT NULL,
  `description` text NOT NULL,
  `opens_at` datetime NOT NULL,
  `closes_at` datetime NOT NULL,
  `status` enum('draft','open','closed') NOT NULL DEFAULT 'draft',
  `results_published_at` datetime DEFAULT NULL,
  `created_by` bigint(20) UNSIGNED DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Dumping data for table `elections`
--

INSERT INTO `elections` (`id`, `title`, `description`, `opens_at`, `closes_at`, `status`, `results_published_at`, `created_by`, `created_at`, `updated_at`) VALUES
(1, 'Community Council Election 2026', 'Choose a representative for the 2026?2028 community council term.', '2026-11-01 09:00:00', '2026-11-12 17:00:00', 'open', NULL, NULL, '2026-11-05 11:32:42', '2026-11-05 11:32:42'),
(7, 'election of secretary', 'election of secretary is composed of candidates', '2026-11-06 00:05:00', '2026-11-06 12:40:00', 'open', NULL, 17, '2026-11-05 21:41:02', '2026-11-05 22:05:12'),
(8, 'abayobozi b inzengo', 'amatora', '2026-11-06 00:35:00', '2026-11-06 03:38:00', 'draft', NULL, 17, '2026-11-06 06:37:49', '2026-11-06 06:37:49');

-- --------------------------------------------------------

--
-- Table structure for table `users`
--

CREATE TABLE `users` (
  `id` bigint(20) UNSIGNED NOT NULL,
  `first_name` varchar(60) NOT NULL,
  `last_name` varchar(60) NOT NULL,
  `email` varchar(254) NOT NULL,
  `password_hash` varchar(255) NOT NULL,
  `role` enum('voter','candidate','auditor','admin') NOT NULL DEFAULT 'voter',
  `approval_status` enum('pending','approved','rejected') NOT NULL DEFAULT 'pending',
  `eligibility_status` enum('pending','verified','rejected') NOT NULL DEFAULT 'pending',
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `admin_guard` tinyint(4) GENERATED ALWAYS AS (case when `role` = 'admin' then 1 else NULL end) STORED
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Dumping data for table `users`
--

INSERT INTO `users` (`id`, `first_name`, `last_name`, `email`, `password_hash`, `role`, `approval_status`, `eligibility_status`, `created_at`) VALUES
(7, 'elyse', 'niyigena', 'niyigenaelyserr@gmail.com', '$2y$10$Oqyv0t47EogicdWqudSP6.R6lxJBP51A8KKdqQJ8TsBSz5tHAz9qC', 'voter', 'approved', 'pending', '2026-11-05 11:57:07'),
(10, 'eric', 'mbabazi', 'eri@gmail.com', '$2y$10$B06UhgbULKNBJzqFOzryj.tYNHzvMz3O/XEJuWsVSf//h6NQWdNJG', 'voter', 'approved', 'pending', '2026-11-05 12:15:23'),
(14, 'ffff', 'gggg', 'ggg@gmail.com', '$2y$10$hADQJ.PrVttq7gr35PWLVuttSFhhf0ABQjwkhZbgxDYEJ2PDw/cmi', 'voter', 'approved', 'pending', '2026-11-05 12:23:11'),
(17, 'elyse', 'Administrator', 'elyse@gmail.com', '$2y$10$89SMMEo/Rt.5yaVH5VMJZOnlR7Ot7reEtd4E8PQ900UwlU1cL0FHm', 'admin', 'approved', 'verified', '2026-11-05 13:07:06'),
(20, 'alice', 'mutoni', 'mutoni@gmail.com', '$2y$10$y3NOnSOtjXeLv38yAElELOE7GV24WXL88u3zV4gFatcRXCu7YuOxO', 'auditor', 'approved', 'pending', '2026-11-05 13:37:03'),
(24, 'Grace', 'Dusengimana', 'dusengiman@gmail.co', '$2y$10$UieQZE7i8rDu/rkdBbp2RuuXfnF4L.IJQcztHJVgG/RMHDFApkcIm', 'auditor', 'approved', 'pending', '2026-11-05 20:41:06'),
(25, 'rdldgf', 'sdfd', 'dfdf@gmail.com', '$2y$10$hCtv2Bo6tA7gCV/r0etYiugJSC8DZcOsfa664OISjS9Lbs1NXghYq', 'auditor', 'pending', 'pending', '2026-11-13 10:09:04');

-- --------------------------------------------------------

--
-- Table structure for table `voter_participation`
--

CREATE TABLE `voter_participation` (
  `id` bigint(20) UNSIGNED NOT NULL,
  `election_id` bigint(20) UNSIGNED NOT NULL,
  `voter_id` bigint(20) UNSIGNED NOT NULL,
  `cast_at` timestamp NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Indexes for dumped tables
--

--
-- Indexes for table `audit_log`
--
ALTER TABLE `audit_log`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_audit_log_created` (`created_at`),
  ADD KEY `fk_audit_actor` (`actor_id`);

--
-- Indexes for table `ballots`
--
ALTER TABLE `ballots`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_ballots_election_candidate` (`election_id`,`candidate_id`),
  ADD KEY `fk_ballots_candidate` (`candidate_id`);

--
-- Indexes for table `candidates`
--
ALTER TABLE `candidates`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_candidates_election_status` (`election_id`,`status`);

--
-- Indexes for table `elections`
--
ALTER TABLE `elections`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_elections_status_dates` (`status`,`opens_at`,`closes_at`),
  ADD KEY `fk_elections_created_by` (`created_by`);

--
-- Indexes for table `users`
--
ALTER TABLE `users`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uq_users_email` (`email`),
  ADD UNIQUE KEY `uq_users_single_admin` (`admin_guard`);

--
-- Indexes for table `voter_participation`
--
ALTER TABLE `voter_participation`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uq_voter_participation` (`election_id`,`voter_id`),
  ADD KEY `fk_participation_voter` (`voter_id`);

--
-- AUTO_INCREMENT for dumped tables
--

--
-- AUTO_INCREMENT for table `audit_log`
--
ALTER TABLE `audit_log`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=25;

--
-- AUTO_INCREMENT for table `ballots`
--
ALTER TABLE `ballots`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=3;

--
-- AUTO_INCREMENT for table `candidates`
--
ALTER TABLE `candidates`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=18;

--
-- AUTO_INCREMENT for table `elections`
--
ALTER TABLE `elections`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=9;

--
-- AUTO_INCREMENT for table `users`
--
ALTER TABLE `users`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=26;

--
-- AUTO_INCREMENT for table `voter_participation`
--
ALTER TABLE `voter_participation`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=5;

--
-- Constraints for dumped tables
--

--
-- Constraints for table `audit_log`
--
ALTER TABLE `audit_log`
  ADD CONSTRAINT `fk_audit_actor` FOREIGN KEY (`actor_id`) REFERENCES `users` (`id`) ON DELETE SET NULL;

--
-- Constraints for table `ballots`
--
ALTER TABLE `ballots`
  ADD CONSTRAINT `fk_ballots_candidate` FOREIGN KEY (`candidate_id`) REFERENCES `candidates` (`id`) ON DELETE CASCADE,
  ADD CONSTRAINT `fk_ballots_election` FOREIGN KEY (`election_id`) REFERENCES `elections` (`id`) ON DELETE CASCADE;

--
-- Constraints for table `candidates`
--
ALTER TABLE `candidates`
  ADD CONSTRAINT `fk_candidates_election` FOREIGN KEY (`election_id`) REFERENCES `elections` (`id`) ON DELETE CASCADE;

--
-- Constraints for table `elections`
--
ALTER TABLE `elections`
  ADD CONSTRAINT `fk_elections_created_by` FOREIGN KEY (`created_by`) REFERENCES `users` (`id`) ON DELETE SET NULL;

--
-- Constraints for table `voter_participation`
--
ALTER TABLE `voter_participation`
  ADD CONSTRAINT `fk_participation_election` FOREIGN KEY (`election_id`) REFERENCES `elections` (`id`) ON DELETE CASCADE,
  ADD CONSTRAINT `fk_participation_voter` FOREIGN KEY (`voter_id`) REFERENCES `users` (`id`) ON DELETE CASCADE;
COMMIT;

/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40101 SET CHARACTER_SET_RESULTS=@OLD_CHARACTER_SET_RESULTS */;
/*!40101 SET COLLATION_CONNECTION=@OLD_COLLATION_CONNECTION */;
