-- An account is a login and a password that stand for an owner of reservations. "user_id" is the
-- id reservations are stored under: the anonymous id of the browser the account was created in,
-- so the reservations made before the account existed belong to it from the start.

CREATE TABLE "accounts" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "login" TEXT NOT NULL,
  "password_hash" TEXT NOT NULL,
  "user_id" TEXT NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "accounts_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "accounts_login_format" CHECK ("login" ~ '^[a-z0-9._-]{3,32}$')
);

CREATE UNIQUE INDEX "accounts_login_key" ON "accounts"("login");
CREATE UNIQUE INDEX "accounts_user_id_key" ON "accounts"("user_id");
