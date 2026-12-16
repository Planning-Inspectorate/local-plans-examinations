BEGIN TRY

BEGIN TRAN;

-- Ensure the reference data exists before the foreign key is added.
IF NOT EXISTS (SELECT 1 FROM [dbo].[Gateway2Status] WHERE [id] = 'awaiting-sla')
    INSERT INTO [dbo].[Gateway2Status] ([id], [displayName], [displayOrder]) VALUES ('awaiting-sla', 'Awaiting SLA', 1);
IF NOT EXISTS (SELECT 1 FROM [dbo].[Gateway2Status] WHERE [id] = 'gw2-pending')
    INSERT INTO [dbo].[Gateway2Status] ([id], [displayName], [displayOrder]) VALUES ('gw2-pending', 'GW2 pending', 2);
IF NOT EXISTS (SELECT 1 FROM [dbo].[Gateway2Status] WHERE [id] = 'gw2-received')
    INSERT INTO [dbo].[Gateway2Status] ([id], [displayName], [displayOrder]) VALUES ('gw2-received', 'GW2 received', 3);
IF NOT EXISTS (SELECT 1 FROM [dbo].[Gateway2Status] WHERE [id] = 'gw2-workshop-confirmed')
    INSERT INTO [dbo].[Gateway2Status] ([id], [displayName], [displayOrder]) VALUES ('gw2-workshop-confirmed', 'GW2 workshop confirmed', 4);
IF NOT EXISTS (SELECT 1 FROM [dbo].[Gateway2Status] WHERE [id] = 'gw2-report')
    INSERT INTO [dbo].[Gateway2Status] ([id], [displayName], [displayOrder]) VALUES ('gw2-report', 'GW2 report', 5);

ALTER TABLE [dbo].[Gateway2Info]
    ADD [status] NVARCHAR(50) NOT NULL CONSTRAINT [Gateway2Info_status_df] DEFAULT 'awaiting-sla';

-- Backfill the persisted status using the same ordering as the application calculation.
EXEC(N'
UPDATE [gateway2Info]
SET [status] = ''gw2-pending''
FROM [dbo].[Gateway2Info] AS [gateway2Info]
INNER JOIN [dbo].[Gateway1Info] AS [gateway1Info] ON [gateway1Info].[caseId] = [gateway2Info].[caseId]
WHERE [gateway1Info].[slaReceivedDate] IS NOT NULL;

UPDATE [gateway2Info]
SET [status] = ''gw2-received''
FROM [dbo].[Gateway2Info] AS [gateway2Info]
WHERE EXISTS (
    SELECT 1
    FROM [dbo].[Document] AS [document]
    WHERE [document].[caseId] = [gateway2Info].[caseId]
      AND [document].[documentSetId] IN (
          ''g2-cover-letter'',
          ''g2-timetable'',
          ''g2-init-doc'',
          ''g2-draft-stat-comp'',
          ''g2-draft-stat-sound'',
          ''g2-workshop-docs'',
          ''g2-notice-intent'',
          ''g2-scoping-cons'',
          ''g2-cons-summ'',
          ''g2-g1-self-assess'',
          ''g2-cons-of-proposed'',
          ''g2-sum-of-cons'',
          ''engagement-evidence'',
          ''g2-plan-content'',
          ''g2-evidence-progress'',
          ''g2-policies-map''
      )
      AND [document].[isDeleted] = 0
      AND [document].[isTemp] = 0
);

UPDATE [gateway2Info]
SET [status] = ''gw2-workshop-confirmed''
FROM [dbo].[Gateway2Info] AS [gateway2Info]
WHERE EXISTS (
    SELECT 1
    FROM [dbo].[Gateway2Workshop] AS [workshop]
    WHERE [workshop].[gateway2InfoId] = [gateway2Info].[id]
)
AND NOT EXISTS (
    SELECT 1
    FROM [dbo].[Gateway2Workshop] AS [workshop]
    WHERE [workshop].[gateway2InfoId] = [gateway2Info].[id]
      AND ([workshop].[workshopDate] IS NULL OR [workshop].[workshopDate] <= CURRENT_TIMESTAMP
           OR ([workshop].[workshopLocationType] IS NULL AND [workshop].[workshopVenueName] IS NULL))
);

UPDATE [gateway2Info]
SET [status] = ''gw2-report''
FROM [dbo].[Gateway2Info] AS [gateway2Info]
WHERE EXISTS (
       SELECT 1
       FROM [dbo].[Document] AS [document]
       WHERE [document].[caseId] = [gateway2Info].[caseId]
         AND [document].[documentSetId] = ''g2-report''
         AND [document].[isDeleted] = 0
         AND [document].[isTemp] = 0
   )
   OR (
       EXISTS (SELECT 1 FROM [dbo].[Gateway2Workshop] AS [workshop] WHERE [workshop].[gateway2InfoId] = [gateway2Info].[id])
       AND NOT EXISTS (
           SELECT 1
           FROM [dbo].[Gateway2Workshop] AS [workshop]
           WHERE [workshop].[gateway2InfoId] = [gateway2Info].[id]
             AND ([workshop].[workshopDate] IS NULL OR [workshop].[workshopDate] >= CURRENT_TIMESTAMP)
       )
   );
');

-- AddForeignKey
ALTER TABLE [dbo].[Gateway2Info] ADD CONSTRAINT [Gateway2Info_status_fkey]
    FOREIGN KEY ([status]) REFERENCES [dbo].[Gateway2Status]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- CreateIndex
CREATE NONCLUSTERED INDEX [Gateway2Info_status_idx] ON [dbo].[Gateway2Info]([status]);

COMMIT TRAN;

END TRY
BEGIN CATCH

IF @@TRANCOUNT > 0
BEGIN
    ROLLBACK TRAN;
END;
THROW

END CATCH
