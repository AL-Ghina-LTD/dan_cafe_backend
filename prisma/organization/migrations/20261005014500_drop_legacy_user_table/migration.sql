-- Drop legacy email/password customer table (retired with /api/user/* removal; verified empty before migrate).
DROP TABLE IF EXISTS "User";
