-- AlterTable
ALTER TABLE "Project" ADD COLUMN     "repository" TEXT;

-- CreateTable
CREATE TABLE "ClientAccess" (
    "id" UUID NOT NULL,
    "projectId" UUID NOT NULL,
    "userId" UUID,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "hash" TEXT,
    "expires" TIMESTAMP(3) NOT NULL,
    "revoked" TIMESTAMP(3),
    "joined" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ClientAccess_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Assignment" (
    "id" UUID NOT NULL,
    "accessId" UUID NOT NULL,
    "analysisId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decision" TEXT,
    "comment" TEXT,
    "decidedAt" TIMESTAMP(3),
    "reviewer" TEXT,

    CONSTRAINT "Assignment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Feedback" (
    "id" UUID NOT NULL,
    "assignmentId" UUID NOT NULL,
    "author" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "target" UUID NOT NULL,
    "content" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolution" TEXT,
    "resolvedAt" TIMESTAMP(3),

    CONSTRAINT "Feedback_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Proposal" (
    "id" UUID NOT NULL,
    "baselineId" UUID NOT NULL,
    "resultId" UUID,
    "message" TEXT NOT NULL,
    "items" JSONB NOT NULL,
    "decisions" JSONB NOT NULL DEFAULT '[]',
    "revision" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Proposal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GitConnection" (
    "userId" UUID NOT NULL,
    "login" TEXT,
    "secret" TEXT,
    "expires" TIMESTAMP(3),
    "challenge" TEXT,
    "verifier" TEXT,
    "until" TIMESTAMP(3),

    CONSTRAINT "GitConnection_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "TaskExport" (
    "id" UUID NOT NULL,
    "projectId" UUID NOT NULL,
    "key" UUID NOT NULL,
    "requirementId" UUID NOT NULL,
    "repoId" TEXT NOT NULL,
    "repo" TEXT NOT NULL,
    "actor" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "reason" TEXT,
    "issueId" TEXT,
    "number" INTEGER,
    "url" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TaskExport_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ClientAccess_hash_key" ON "ClientAccess"("hash");

-- CreateIndex
CREATE INDEX "ClientAccess_userId_revoked_idx" ON "ClientAccess"("userId", "revoked");

-- CreateIndex
CREATE INDEX "ClientAccess_projectId_email_idx" ON "ClientAccess"("projectId", "email");

-- CreateIndex
CREATE INDEX "Assignment_analysisId_idx" ON "Assignment"("analysisId");

-- CreateIndex
CREATE UNIQUE INDEX "Assignment_accessId_analysisId_key" ON "Assignment"("accessId", "analysisId");

-- CreateIndex
CREATE INDEX "Feedback_assignmentId_idx" ON "Feedback"("assignmentId");

-- CreateIndex
CREATE UNIQUE INDEX "Proposal_resultId_key" ON "Proposal"("resultId");

-- CreateIndex
CREATE INDEX "Proposal_baselineId_idx" ON "Proposal"("baselineId");

-- CreateIndex
CREATE UNIQUE INDEX "GitConnection_challenge_key" ON "GitConnection"("challenge");

-- CreateIndex
CREATE UNIQUE INDEX "TaskExport_projectId_key_repoId_key" ON "TaskExport"("projectId", "key", "repoId");

-- AddForeignKey
ALTER TABLE "ClientAccess" ADD CONSTRAINT "ClientAccess_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientAccess" ADD CONSTRAINT "ClientAccess_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Assignment" ADD CONSTRAINT "Assignment_accessId_fkey" FOREIGN KEY ("accessId") REFERENCES "ClientAccess"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Assignment" ADD CONSTRAINT "Assignment_analysisId_fkey" FOREIGN KEY ("analysisId") REFERENCES "Analysis"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Feedback" ADD CONSTRAINT "Feedback_assignmentId_fkey" FOREIGN KEY ("assignmentId") REFERENCES "Assignment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Proposal" ADD CONSTRAINT "Proposal_baselineId_fkey" FOREIGN KEY ("baselineId") REFERENCES "Analysis"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Proposal" ADD CONSTRAINT "Proposal_resultId_fkey" FOREIGN KEY ("resultId") REFERENCES "Analysis"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GitConnection" ADD CONSTRAINT "GitConnection_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TaskExport" ADD CONSTRAINT "TaskExport_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TaskExport" ADD CONSTRAINT "TaskExport_requirementId_fkey" FOREIGN KEY ("requirementId") REFERENCES "Requirement"("id") ON DELETE CASCADE ON UPDATE CASCADE;

