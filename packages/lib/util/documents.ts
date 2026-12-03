import { randomUUID } from 'node:crypto';
import type { Request, Response } from 'express';
import type { UploadedFile } from '@pins/local-plans-lib/forms/custom-components/file-uploader/index.ts';
import type { Service } from '../app/service.ts';
import {
	DOCUMENT_SOURCE_SYSTEM_ID,
	VIRUS_CHECK_STATUS_ID
} from '@pins/local-plans-database/src/seed/static-data/ids/index.ts';

export type RequestWithCurrentCase = Request & {
	currentCase?: {
		id?: string;
	};
};

export type DocumentGuidOrName =
	{ documentGuid: string; documentName?: never } | { documentGuid?: never; documentName: string };

type DocumentVersionRow = {
	version: number;
	originalFilename: string | null;
	fileName: string | null;
	mime: string | null;
	size: number | null;
	blobStorageContainer: string | null;
	blobStoragePath: string | null;
	dateCreated: Date | null;
	documentURI: string | null;
	virusCheckStatus: string | null;
	isDeleted: boolean;
};

type DocumentRow = {
	guid: string;
	name: string;
	documentSetId: string;
	isDeleted: boolean;
	latestDocumentVersion: DocumentVersionRow | null;
	isTemp: boolean;
};

type SyncDocumentsParams = {
	caseId: string;
	documentSetId: string;
	uploadedFiles: UploadedFile[];
};

type DocumentSetRow = {
	id: string;
	folderName: string;
};

type TransactionClient = Omit<Service['db'], '$connect' | '$disconnect' | '$on' | '$transaction' | '$use' | '$extends'>;

export class DocumentUtil {
	// Saves the current upload state.
	public static async saveDocuments(
		service: Service,
		req: Request,
		documentSetFolderName: string,
		uploadedFiles: UploadedFile[],
		isTemp?: boolean
	): Promise<void> {
		const caseId = (req as RequestWithCurrentCase).currentCase?.id;
		if (!caseId) {
			throw new Error('Cannot save documents without a loaded case');
		}

		const documentSetId = await this.getDocumentSetIdByFolderName(service, documentSetFolderName);

		await this.syncDocuments(
			service,
			{
				caseId,
				documentSetId,
				uploadedFiles
			},
			isTemp
		);
	}

	public static async findExistingDocuments({
		service,
		request,
		documentSetFolderName
	}: {
		service: Service;
		request: Request;
		documentSetFolderName: string;
	}): Promise<DocumentRow[]> {
		const caseId = (request as RequestWithCurrentCase).currentCase?.id;
		if (!caseId) {
			throw new Error('Cannot find documents without a loaded case');
		}

		const documentSetId = await this.getDocumentSetIdByFolderName(service, documentSetFolderName);

		const existingDocuments = await service.db.document.findMany({
			where: {
				caseId,
				documentSetId
			},
			include: {
				latestDocumentVersion: true
			}
		});
		if (!existingDocuments?.length) {
			return [];
		}

		return existingDocuments;
	}

	public static async saveDocumentsOverride({
		service,
		request,
		documentSetFolderName,
		temporaryUploadedFiles,
		existingDocuments,
		isTemp
	}: {
		service: Service;
		request: Request;
		documentSetFolderName: string;
		temporaryUploadedFiles: UploadedFile[];
		existingDocuments: DocumentRow[];
		isTemp: boolean;
	}) {
		const caseId = (request as RequestWithCurrentCase).currentCase?.id;
		if (!caseId) {
			throw new Error('Cannot save documents without a loaded case');
		}

		const existingDocsNames = new Set(
			existingDocuments.filter((existingDocument) => !existingDocument.isDeleted).map((file) => file.name)
		);
		const docsToUpload = temporaryUploadedFiles.filter((file) => !existingDocsNames.has(file.path ?? ''));

		const documentSetId = await this.getDocumentSetIdByFolderName(service, documentSetFolderName);
		const tempDocs = docsToUpload.map((file) => ({ caseId, documentSetId, isTemp, file }));

		await service.db.$transaction(async (tx) => {
			for (const file of tempDocs) {
				await this.createDocument(tx, file);
			}
		});
	}

	public static async restoreDocuments({
		service,
		temporaryUploadedFiles,
		existingDocuments
	}: {
		service: Service;
		temporaryUploadedFiles: UploadedFile[];
		existingDocuments: DocumentRow[];
	}) {
		const uploadedFileIds = new Set(temporaryUploadedFiles.map((file) => file.id));
		const documentsToRestore = existingDocuments.filter((document) => {
			const fileId = this.getDocumentUploadedFileId(document);
			return fileId && uploadedFileIds.has(fileId) && (document.isDeleted || document.latestDocumentVersion?.isDeleted);
		});

		for (const document of documentsToRestore) {
			await service.db.$transaction(async (tx) => {
				await this.restoreDocument(tx, document);
			});
		}
	}

	public static async deleteDocuments({
		service,
		temporaryUploadedFiles,
		existingDocuments,
		fileId
	}: {
		service: Service;
		temporaryUploadedFiles: UploadedFile[];
		existingDocuments: DocumentRow[];
		fileId?: string;
	}) {
		const docsToDelete = fileId
			? existingDocuments
					.filter((document) => this.getDocumentUploadedFileId(document) === fileId)
					.map((document) => document.guid)
			: existingDocuments
					.filter((document) => {
						const fileId = this.getDocumentUploadedFileId(document);
						if (fileId && temporaryUploadedFiles.some((file) => file.id === fileId)) {
							return false;
						}
						return !document.isDeleted || !document.latestDocumentVersion?.isDeleted;
					})
					.map((document) => document.guid);

		await service.db.$transaction(async (tx) => {
			for (const document of docsToDelete) {
				await this.softDeleteDocument(tx, document);
			}
		});
	}

	public static async loadTempUploadedDocuments(
		service: Service,
		caseId: string,
		documentSetId: string
	): Promise<UploadedFile[]> {
		const documents = (await service.db.document.findMany({
			where: {
				caseId,
				documentSetId,
				AND: [{ isDeleted: false }, { isTemp: true }]
			},
			include: {
				latestDocumentVersion: true
			},
			orderBy: {
				createdAt: 'asc'
			}
		})) as DocumentRow[];

		return documents.map(this.mapDocumentToUploadedFile).filter((file): file is UploadedFile => Boolean(file));
	}

	public static async cleanUpTempDocuments(service: Service, caseId: string, documentSetFolderName: string) {
		const documentSetId = await this.getDocumentSetIdByFolderName(service, documentSetFolderName);
		const documents = await this.loadTempUploadedDocuments(service, caseId, documentSetId);
		for (const document of documents) {
			await service.db.$transaction(async (tx) => {
				await this.softDeleteDocument(tx, document.metadata?.documentGuid as string);
			});
		}
	}
	// Reads active documents from the database.
	public static async loadUploadedDocuments(
		service: Service,
		caseId: string,
		documentSetId: string,
		{ includeTemp = false }: { includeTemp?: boolean } = {}
	): Promise<UploadedFile[]> {
		const documents = (await service.db.document.findMany({
			where: {
				caseId,
				documentSetId,
				isDeleted: false,
				...(includeTemp ? {} : { isTemp: false })
			},
			include: {
				latestDocumentVersion: true
			},
			orderBy: {
				createdAt: 'asc'
			}
		})) as DocumentRow[];
		return documents.map(this.mapDocumentToUploadedFile).filter((file): file is UploadedFile => Boolean(file));
	}

	public static async getLatestDocumentBlobDetails(
		service: Service,
		documentGuidOrName: DocumentGuidOrName,
		{ includeDeleted = false }: { includeDeleted?: boolean } = {}
	) {
		const nameQuery = { name: documentGuidOrName.documentName };
		const guidQuery = { guid: documentGuidOrName.documentGuid };
		const query: Record<string, string | undefined>[] = [];
		if (documentGuidOrName.documentName) {
			query.push(nameQuery);
		}
		if (documentGuidOrName.documentGuid) {
			query.push(guidQuery);
		}
		const latestDocument = await service.db.document.findFirst({
			select: {
				latestDocumentVersion: {
					select: {
						blobStorageContainer: true,
						blobStoragePath: true,
						fileName: true
					}
				}
			},
			where: {
				...(query.length > 1 ? { OR: query } : query.at(0)),
				...(includeDeleted ? {} : { isDeleted: false })
			}
		});
		const errorDetail = documentGuidOrName.documentName
			? `name '${documentGuidOrName.documentName}'`
			: `guid '${documentGuidOrName.documentGuid}'`;
		if (!latestDocument || !latestDocument.latestDocumentVersion) {
			throw new Error(`Could not find an active document version for document with ${errorDetail}`);
		}
		const containerName = latestDocument.latestDocumentVersion.blobStorageContainer;
		const blobPath = latestDocument.latestDocumentVersion.blobStoragePath;
		const fileName = latestDocument.latestDocumentVersion.fileName;
		if (!containerName) {
			throw new Error(`blobStorageContainer is null for the latest version of document with ${errorDetail}`);
		}
		if (!blobPath) {
			throw new Error(`blobStoragePath is null for the latest version of document with ${errorDetail}`);
		}
		if (!fileName) {
			throw new Error(`fileName is null for the latest version of document with ${errorDetail}`);
		}
		return {
			containerName: containerName,
			blobPath: blobPath,
			fileName: fileName
		};
	}

	// Makes the database match the uploaded file list.
	protected static async syncDocuments(
		service: Service,
		{ caseId, documentSetId, uploadedFiles }: SyncDocumentsParams,
		isTemp?: boolean
	): Promise<void> {
		const existingDocuments = (await service.db.document.findMany({
			where: {
				caseId,
				documentSetId
			},
			include: {
				latestDocumentVersion: true
			}
		})) as DocumentRow[];

		const uploadedFileIds = new Set(uploadedFiles.map((file) => file.id));
		const existingDocumentsByFileId = new Map<string, DocumentRow>();
		for (const document of existingDocuments) {
			const fileId = this.getDocumentUploadedFileId(document);
			if (fileId) {
				existingDocumentsByFileId.set(fileId, document);
			}
		}

		await service.db.$transaction(async (tx) => {
			for (const document of existingDocuments) {
				const fileId = this.getDocumentUploadedFileId(document);
				if (fileId && uploadedFileIds.has(fileId)) {
					if (document.isDeleted || document.latestDocumentVersion?.isDeleted) {
						await this.restoreDocument(tx, document);
					}
					continue;
				}

				if (!document.isDeleted) {
					await this.softDeleteDocument(tx, document.guid);
				}
			}

			for (const file of uploadedFiles) {
				const existingDocument = existingDocumentsByFileId.get(file.id);
				if (existingDocument) {
					continue;
				}
				await this.createDocument(tx, { caseId, documentSetId, file, isTemp: isTemp });
			}
		});
	}

	// Converts a document row into the uploader shape.
	protected static mapDocumentToUploadedFile(document: DocumentRow): UploadedFile | undefined {
		const version = document.latestDocumentVersion;
		if (!version || version.isDeleted) {
			return undefined;
		}

		return {
			id: document.name,
			fileName: version.originalFilename ?? version.fileName ?? document.name,
			mimeType: version.mime ?? 'application/octet-stream',
			size: version.size ?? 0,
			storageProvider: 'blob',
			containerName: version.blobStorageContainer ?? undefined,
			path: version.blobStoragePath ?? undefined,
			url: version.documentURI ?? undefined,
			dateCreated: version.dateCreated ?? undefined,
			virusCheckStatus: version.virusCheckStatus ?? undefined,
			metadata: {
				documentGuid: document.guid,
				documentSetId: document.documentSetId,
				version: version.version
			},
			isTemp: document.isTemp
		};
	}

	// Gets the uploaded file id stored on this document row.
	// This matches the file.id used by the session uploader,
	// which is persisted as document.name during createDocument.
	protected static getDocumentUploadedFileId(document: DocumentRow): string | undefined {
		return document.name;
	}

	// Finds document set reference data for all configured question URLs/folder names.
	public static async getDocumentSetIdsByFolderName(
		service: Service,
		documentSetFolderNames: string[]
	): Promise<Map<string, string>> {
		const uniqueFolderNames = [...new Set(documentSetFolderNames)];
		const documentSets = (await service.db.documentSet.findMany({
			where: {
				folderName: {
					in: uniqueFolderNames
				}
			},
			select: {
				id: true,
				folderName: true
			}
		})) as DocumentSetRow[];

		const documentSetIdsByFolderName = new Map(
			documentSets.map((documentSet) => [documentSet.folderName, documentSet.id])
		);

		for (const folderName of uniqueFolderNames) {
			if (!documentSetIdsByFolderName.has(folderName)) {
				throw new Error(`Missing document set reference data for "${folderName}". Run the database static seed.`);
			}
		}

		return documentSetIdsByFolderName;
	}

	// Finds the document set reference data from the question URL/folder name.
	protected static async getDocumentSetIdByFolderName(
		service: Service,
		documentSetFolderName: string
	): Promise<string> {
		const documentSet = await service.db.documentSet.findFirst({
			where: {
				folderName: documentSetFolderName
			},
			select: {
				id: true
			}
		});

		if (!documentSet) {
			throw new Error(
				`Missing document set reference data for "${documentSetFolderName}". Run the database static seed.`
			);
		}

		return documentSet.id;
	}

	// Creates the document and its first version.
	protected static async createDocument(
		tx: TransactionClient,
		{
			caseId,
			documentSetId,
			file,
			isTemp
		}: { caseId: string; documentSetId: string; file: UploadedFile; isTemp?: boolean }
	) {
		const guid = randomUUID();
		const version = 1;

		await tx.document.create({
			data: {
				guid,
				name: file.id,
				caseId,
				documentSetId,
				isTemp: isTemp
			}
		});

		await tx.documentVersion.create({
			data: {
				documentGuid: guid,
				version,
				originalFilename: file.fileName,
				fileName: file.fileName,
				mime: file.mimeType,
				size: file.size,
				blobStorageContainer: file.containerName,
				blobStoragePath: file.path ?? file.id,
				documentURI: file.url,
				sourceSystem: DOCUMENT_SOURCE_SYSTEM_ID.FRONT_OFFICE,
				virusCheckStatus: VIRUS_CHECK_STATUS_ID.NOT_SCANNED
			}
		});

		await tx.document.update({
			where: {
				guid
			},
			data: {
				latestVersionId: version
			}
		});
	}

	// Marks a document and all versions as deleted.
	protected static async softDeleteDocument(tx: TransactionClient, documentGuid: string) {
		await tx.document.update({
			where: {
				guid: documentGuid
			},
			data: {
				isDeleted: true
			}
		});

		await tx.documentVersion.updateMany({
			where: {
				documentGuid
			},
			data: {
				isDeleted: true
			}
		});
	}

	// Brings a previously deleted document back.
	protected static async restoreDocument(tx: TransactionClient, document: DocumentRow) {
		await tx.document.update({
			where: {
				guid: document.guid
			},
			data: {
				isDeleted: false
			}
		});

		if (!document.latestDocumentVersion) {
			return;
		}

		await tx.documentVersion.update({
			where: {
				// eslint-disable-next-line camelcase
				documentGuid_version: {
					documentGuid: document.guid,
					version: document.latestDocumentVersion.version
				}
			},
			data: {
				isDeleted: false
			}
		});
	}
	public static async updateTemporaryDocumentToPermanent(service: Service, uploadedFiles: UploadedFile[]) {
		try {
			if (uploadedFiles.length === 0) {
				return;
			}

			const results = await Promise.all(
				uploadedFiles.map(async (file) => (await service.db.document.findFirst({ where: { name: file.path } })) ?? null)
			);

			const foundFiles = results.filter((file) => file !== null);

			if (foundFiles.length !== uploadedFiles.length) {
				throw new Error('not all files found');
			}

			await service.db.document.updateMany({
				where: { guid: { in: foundFiles.map((file) => file.guid) } },
				data: { isTemp: false }
			});
		} catch (err) {
			service.logger.error(err);
			throw err;
		}
	}

	public static async downloadDocumentToResponse(
		service: Service,
		documentGuidOrName: DocumentGuidOrName,
		res: Response,
		options: { includeDeleted?: boolean } = {}
	) {
		const blobDetails = await this.getLatestDocumentBlobDetails(service, documentGuidOrName, options);
		const blobPath = blobDetails.blobPath;
		const fileName = blobDetails.fileName;
		const blobStorageUtil = service.createFileStorage(undefined, blobDetails.containerName);
		await blobStorageUtil.downloadToExpressResponse(blobPath, fileName, res);
	}

	public static commitTempDocuments(service: Service, caseId: string, documentSetIds: string[]) {
		return service.db.document.updateMany({
			where: {
				caseId,
				documentSetId: { in: documentSetIds },
				isTemp: true,
				isDeleted: false
			},
			data: {
				isTemp: false
			}
		});
	}
}
