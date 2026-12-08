BEGIN TRY

BEGIN TRAN;

CREATE TABLE [dbo].[QaInspector] (
    [id] UNIQUEIDENTIFIER NOT NULL,
    [examinationInfoId] UNIQUEIDENTIFIER NOT NULL,
    [name] NVARCHAR(1000) NOT NULL,
    [appointmentDate] DATETIME2 NULL,
    [createdDate] DATETIME2 NOT NULL CONSTRAINT [QaInspector_createdDate_df] DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT [QaInspector_pkey] PRIMARY KEY CLUSTERED ([id])
);

CREATE NONCLUSTERED INDEX [QaInspector_examinationInfoId_idx] ON [dbo].[QaInspector]([examinationInfoId]);

ALTER TABLE [dbo].[QaInspector] ADD CONSTRAINT [QaInspector_examinationInfoId_fkey]
  FOREIGN KEY ([examinationInfoId]) REFERENCES [dbo].[ExaminationInfo]([id]) ON DELETE CASCADE ON UPDATE CASCADE;

-- Preserve QA inspectors stored by the previous examination journey. Those fields do not
-- contain appointment dates, so migrated records deliberately keep appointmentDate as NULL.
INSERT INTO [dbo].[QaInspector] ([id], [examinationInfoId], [name])
SELECT
    NEWID(),
    ei.[id],
    legacy.[name]
FROM [dbo].[ExaminationInfo] ei
CROSS APPLY (VALUES
    (ei.[qaInspector1]),
    (ei.[qaInspector2]),
    (ei.[qaInspector3])
) legacy ([name])
WHERE NULLIF(LTRIM(RTRIM(legacy.[name])), '') IS NOT NULL;

COMMIT TRAN;

END TRY
BEGIN CATCH

IF @@TRANCOUNT > 0
BEGIN
    ROLLBACK TRAN;
END;
THROW

END CATCH
