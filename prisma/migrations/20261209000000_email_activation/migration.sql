-- Email activation: a new account must confirm its address before it can sign in.
-- Every account that exists today counts as already confirmed, so nobody is locked out.
ALTER TABLE "User" ADD COLUMN "emailVerifiedAt" TIMESTAMP(3),
ADD COLUMN "emailVerifyToken" TEXT,
ADD COLUMN "emailVerifyExpiry" TIMESTAMP(3);

UPDATE "User" SET "emailVerifiedAt" = "createdAt";

CREATE UNIQUE INDEX "User_emailVerifyToken_key" ON "User"("emailVerifyToken");
