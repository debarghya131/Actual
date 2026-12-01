CREATE TABLE "monthly_report_insights" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "scope_id" TEXT NOT NULL DEFAULT 'all',
    "month_key" TEXT NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "monthly_report_insights_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "monthly_report_insights_user_id_scope_id_month_key_key"
ON "monthly_report_insights"("user_id", "scope_id", "month_key");

CREATE INDEX "monthly_report_insights_user_id_month_key_idx"
ON "monthly_report_insights"("user_id", "month_key");

ALTER TABLE "monthly_report_insights"
ADD CONSTRAINT "monthly_report_insights_user_id_fkey"
FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
