CREATE UNIQUE INDEX "ProjectInvitation_pending_project_contractor_key"
ON "ProjectInvitation" ("projectId", "contractorId")
WHERE "status" = 'PENDING';
