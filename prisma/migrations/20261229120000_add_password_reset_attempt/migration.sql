-- CreateTable
CREATE TABLE "PasswordResetAttempt" (
    "id" TEXT NOT NULL,
    "ipHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PasswordResetAttempt_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PasswordResetAttempt_ipHash_createdAt_idx" ON "PasswordResetAttempt"("ipHash", "createdAt");

-- CreateIndex
CREATE INDEX "PasswordResetAttempt_createdAt_idx" ON "PasswordResetAttempt"("createdAt");

