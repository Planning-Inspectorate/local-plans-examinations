BEGIN TRY

BEGIN TRAN;

-- CreateTable
CREATE TABLE [dbo].[PortalUser] (
    [id] UNIQUEIDENTIFIER NOT NULL,
    [email] NVARCHAR(320) NOT NULL,
    [role] NVARCHAR(50) NOT NULL CONSTRAINT [PortalUser_role_df] DEFAULT 'editor',
    [createdBy] NVARCHAR(320),
    [createdDate] DATETIME2 NOT NULL CONSTRAINT [PortalUser_createdDate_df] DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT [PortalUser_pkey] PRIMARY KEY CLUSTERED ([id])
);

-- CreateIndex
CREATE UNIQUE NONCLUSTERED INDEX [PortalUser_email_key] ON [dbo].[PortalUser]([email]);

COMMIT TRAN;

END TRY
BEGIN CATCH

IF @@TRANCOUNT > 0
BEGIN
    ROLLBACK TRAN;
END;
THROW

END CATCH
