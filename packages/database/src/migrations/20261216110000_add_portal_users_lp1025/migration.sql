BEGIN TRY

BEGIN TRAN;

-- CreateTable
CREATE TABLE [dbo].[PortalUser] (
    [id] UNIQUEIDENTIFIER NOT NULL,
    [email] NVARCHAR(320) NOT NULL,
    [createdBy] NVARCHAR(320),
    [createdDate] DATETIME2 NOT NULL CONSTRAINT [PortalUser_createdDate_df] DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT [PortalUser_pkey] PRIMARY KEY CLUSTERED ([id])
);

-- CreateTable
CREATE TABLE [dbo].[PortalUserLpa] (
    [id] UNIQUEIDENTIFIER NOT NULL,
    [portalUserLinkId] UNIQUEIDENTIFIER NOT NULL,
    [lpaCode] NVARCHAR(1000) NOT NULL,
    [role] NVARCHAR(50) NOT NULL CONSTRAINT [PortalUserLpa_role_df] DEFAULT 'editor',
    [createdDate] DATETIME2 NOT NULL CONSTRAINT [PortalUserLpa_createdDate_df] DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT [PortalUserLpa_pkey] PRIMARY KEY CLUSTERED ([id])
);

-- CreateIndex
CREATE UNIQUE NONCLUSTERED INDEX [PortalUser_email_key] ON [dbo].[PortalUser]([email]);

-- CreateIndex
CREATE UNIQUE INDEX [PortalUserLpa_portalUserLinkId_lpaCode_key] ON [dbo].[PortalUserLpa]([portalUserLinkId], [lpaCode]);

-- AddForeignKey
ALTER TABLE [dbo].[PortalUserLpa] ADD CONSTRAINT [PortalUserLpa_portalUserLinkId_fkey] FOREIGN KEY ([portalUserLinkId]) REFERENCES [dbo].[PortalUser]([id]) ON DELETE CASCADE;

-- AddForeignKey
ALTER TABLE [dbo].[PortalUserLpa] ADD CONSTRAINT [PortalUserLpa_lpaCode_fkey] FOREIGN KEY ([lpaCode]) REFERENCES [dbo].[LPA]([lpaCode]) ON DELETE NO ACTION;

COMMIT TRAN;

END TRY
BEGIN CATCH

IF @@TRANCOUNT > 0
BEGIN
    ROLLBACK TRAN;
END;
THROW

END CATCH
