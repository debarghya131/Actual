ALTER TABLE "dashboard_preferences"
  ADD COLUMN IF NOT EXISTS "budget_settings" JSONB NOT NULL DEFAULT '{"rolloverEnabled": false, "alertThreshold": 80, "rolledOverMonths": []}'::jsonb;
