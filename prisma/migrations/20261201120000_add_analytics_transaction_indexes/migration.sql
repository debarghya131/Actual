CREATE INDEX IF NOT EXISTS "transactions_userId_date_idx"
ON "transactions"("userId", "date");

CREATE INDEX IF NOT EXISTS "transactions_userId_accountId_date_idx"
ON "transactions"("userId", "accountId", "date");
