/*
  Warnings:

  - You are about to drop the column `examiningInspector1` on the `ExaminationInfo` table. All the data in the column will be lost.
  - You are about to drop the column `examiningInspector2` on the `ExaminationInfo` table. All the data in the column will be lost.
  - You are about to drop the column `examiningInspector3` on the `ExaminationInfo` table. All the data in the column will be lost.
  - You are about to drop the column `examiningInspectorAppointmentDate` on the `ExaminationInfo` table. All the data in the column will be lost.

*/
BEGIN TRY

BEGIN TRAN;

-- Copy the legacy inspector slots into the related table before removing them.
-- The small createdDate offset preserves the legacy slot order for consumers
-- that display the inspectors in appointment order.
INSERT INTO [dbo].[ExaminingInspector]
([id], [examinationInfoId], [examiningInspector], [appointmentDate], [createdDate])
SELECT
NEWID(),
examinationInfo.[id],
inspectors.[examiningInspector],
appointment.[appointmentDate],
DATEADD(MILLISECOND, inspectors.[slot] - 1, appointment.[appointmentDate])
FROM [dbo].[ExaminationInfo] AS examinationInfo
CROSS APPLY (
VALUES
(1, examinationInfo.[examiningInspector1]),
(2, examinationInfo.[examiningInspector2]),
(3, examinationInfo.[examiningInspector3])
) AS inspectors ([slot], [examiningInspector])
CROSS APPLY (
VALUES (
COALESCE(
examinationInfo.[examiningInspectorAppointmentDate],
examinationInfo.[submissionForExaminationDate],
SYSUTCDATETIME()
)
)
) AS appointment ([appointmentDate])
WHERE NULLIF(LTRIM(RTRIM(inspectors.[examiningInspector])), '') IS NOT NULL;

-- AlterTable
ALTER TABLE [dbo].[ExaminationInfo] DROP COLUMN [examiningInspector1],
[examiningInspector2],
[examiningInspector3],
[examiningInspectorAppointmentDate];

COMMIT TRAN;

END TRY
BEGIN CATCH

IF @@TRANCOUNT > 0
BEGIN
    ROLLBACK TRAN;
END;
THROW

END CATCH
