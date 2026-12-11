-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_TimeSubmission" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "periodStart" TEXT NOT NULL,
    "fromAt" DATETIME NOT NULL,
    "toAt" DATETIME NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'SUBMITTED',
    "note" TEXT NOT NULL DEFAULT '',
    "submittedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewedAt" DATETIME,
    "reviewerName" TEXT NOT NULL DEFAULT '',
    "reasons" TEXT NOT NULL DEFAULT '{}',
    CONSTRAINT "TimeSubmission_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_TimeSubmission" ("fromAt", "id", "note", "periodStart", "reviewedAt", "reviewerName", "status", "submittedAt", "toAt", "userId") SELECT "fromAt", "id", "note", "periodStart", "reviewedAt", "reviewerName", "status", "submittedAt", "toAt", "userId" FROM "TimeSubmission";
DROP TABLE "TimeSubmission";
ALTER TABLE "new_TimeSubmission" RENAME TO "TimeSubmission";
CREATE INDEX "TimeSubmission_userId_fromAt_idx" ON "TimeSubmission"("userId", "fromAt");
CREATE UNIQUE INDEX "TimeSubmission_userId_periodStart_key" ON "TimeSubmission"("userId", "periodStart");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
