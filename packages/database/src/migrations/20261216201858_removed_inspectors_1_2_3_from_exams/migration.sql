/*
  Warnings:

  - You are about to drop the column `examiningInspector1` on the `ExaminationInfo` table. All the data in the column will be lost.
  - You are about to drop the column `examiningInspector2` on the `ExaminationInfo` table. All the data in the column will be lost.
  - You are about to drop the column `examiningInspector3` on the `ExaminationInfo` table. All the data in the column will be lost.
  - You are about to drop the column `examiningInspectorAppointmentDate` on the `ExaminationInfo` table. All the data in the column will be lost.

*/
BEGIN TRY

BEGIN TRAN;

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
