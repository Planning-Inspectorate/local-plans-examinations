BEGIN TRY

BEGIN TRAN;

-- CreateTable
CREATE TABLE [dbo].[ExaminingInspector] (
    [id] UNIQUEIDENTIFIER NOT NULL,
    [examinationInfoId] UNIQUEIDENTIFIER NOT NULL,
    [examiningInspector] NVARCHAR(1000) NOT NULL,
    [appointmentDate] DATETIME2 NOT NULL,
    [createdDate] DATETIME2 NOT NULL CONSTRAINT [ExaminingInspector_createdDate_df] DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT [ExaminingInspector_pkey] PRIMARY KEY CLUSTERED ([id])
);

-- CreateIndex
CREATE NONCLUSTERED INDEX [ExaminingInspector_examinationInfoId_idx] ON [dbo].[ExaminingInspector]([examinationInfoId]);

-- AddForeignKey
ALTER TABLE [dbo].[ExaminingInspector] ADD CONSTRAINT [ExaminingInspector_examinationInfoId_fkey] FOREIGN KEY ([examinationInfoId]) REFERENCES [dbo].[ExaminationInfo]([id]) ON DELETE CASCADE ON UPDATE CASCADE;

COMMIT TRAN;

END TRY
BEGIN CATCH

IF @@TRANCOUNT > 0
BEGIN
    ROLLBACK TRAN;
END;
THROW

END CATCH
