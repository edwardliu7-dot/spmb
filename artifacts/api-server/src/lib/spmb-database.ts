import { unlink } from "node:fs/promises";
import path from "node:path";
import {
  and,
  desc,
  eq,
  ilike,
  inArray,
  ne,
  or,
  sql,
} from "drizzle-orm";
import {
  db,
  applicationFileTable,
  applicationStatusHistoryTable,
  committeeAuditLogTable,
  committeeNotificationReadTable,
  committeeNotificationTable,
  pendaftarTable,
  registrationQuotaAdjustmentTable,
  waitingListTable,
  type InsertPendaftar,
  type Pendaftar,
} from "@workspace/db";
import type { ApplicationFileInput } from "./application-files";
import { logger } from "./logger";
import { resolveStoredUpload, uploadsDirectory } from "./upload-storage";
import { adjustmentScope, getQuotaDefinition, RegistrationQuotaFullError } from "./registration-quota";
import { isTransferRegistration } from "./registration-type";
import { verifyWaitingListAccessToken } from "./waiting-list";

export { uploadsDirectory } from "./upload-storage";

class RegistrationSchemaOutOfDateError extends Error {
  readonly code = "42703";

  constructor() {
    super("Database pendaftaran belum memiliki kolom untuk data siswa pindahan.");
    this.name = "RegistrationSchemaOutOfDateError";
  }
}

const storedDocumentFields = [
  "foto_3x4_path",
  "akte_lahir_path",
  "kartu_keluarga_path",
  "ktp_orangtua_path",
  "bukti_bayar_path",
] as const;

type SchemaMetadata = {
  pendaftarColumns: Set<string>;
  tables: Set<string>;
};

let schemaMetadataPromise: Promise<SchemaMetadata> | undefined;

async function getSchemaMetadata(): Promise<SchemaMetadata> {
  if (!schemaMetadataPromise) {
    schemaMetadataPromise = (async () => {
      const [columnResult, tableResult] = await Promise.all([
        db.execute(sql`
          SELECT column_name
          FROM information_schema.columns
          WHERE table_schema = 'public' AND table_name = 'pendaftar'
        `),
        db.execute(sql`
          SELECT table_name
          FROM information_schema.tables
          WHERE table_schema = 'public'
        `),
      ]);
      const columns = columnResult.rows as Array<{ column_name: string }>;
      const tables = tableResult.rows as Array<{ table_name: string }>;
      return {
        pendaftarColumns: new Set(columns.map((row) => row.column_name)),
        tables: new Set(tables.map((row) => row.table_name)),
      };
    })();
  }
  return schemaMetadataPromise;
}

export async function insertPendaftar(
  values: InsertPendaftar,
  files: ApplicationFileInput[] = [],
  waitingListAccessToken?: string,
) {
  const { pendaftarColumns, tables } = await getSchemaMetadata();
  const isTransfer = isTransferRegistration(values.status_pendaftaran, values.jenjang);
  if (isTransfer && (!pendaftarColumns.has("status_pendaftaran") || !pendaftarColumns.has("kelas_tujuan"))) {
    throw new RegistrationSchemaOutOfDateError();
  }
  const compatibleValues = Object.fromEntries(
    Object.entries(values).filter(([key]) => pendaftarColumns.has(key)),
  ) as InsertPendaftar;
  const hasWaitingListAccess = waitingListAccessToken
    ? await verifyWaitingListAccessToken(waitingListAccessToken, {
        nama: values.nama_calon,
        jenjang: values.jenjang,
        jenisKelamin: values.jenis_kelamin,
      })
    : false;
  const created = await db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(2027202701)`);
    const quotaDefinition = isTransferRegistration(values.status_pendaftaran, values.jenjang)
      ? undefined
      : getQuotaDefinition(values.jenjang);
    if (quotaDefinition?.quota !== null && quotaDefinition?.quota !== undefined) {
      const [levelCount] = await tx
        .select({ count: sql<number>`count(*)` })
        .from(pendaftarTable)
        .where(pendaftarColumns.has("status_pendaftaran") ? and(
          eq(pendaftarTable.jenjang, values.jenjang),
          ne(pendaftarTable.status_pendaftaran, "Pindahan"),
        ) : eq(pendaftarTable.jenjang, values.jenjang));
      const [manualLevel] = tables.has("registration_quota_adjustment")
        ? await tx
            .select({ filled: registrationQuotaAdjustmentTable.filled })
            .from(registrationQuotaAdjustmentTable)
            .where(eq(registrationQuotaAdjustmentTable.scope, adjustmentScope(values.jenjang, null)))
        : [];
      const [waitingLevel] = tables.has("waiting_list")
        ? await tx
            .select({ count: sql<number>`count(*)` })
            .from(waitingListTable)
            .where(and(
              eq(waitingListTable.jenjang, values.jenjang),
              eq(waitingListTable.status, "active"),
            ))
        : [];
      const waitingLevelFilled = Math.max(0, Number(waitingLevel?.count || 0) - (hasWaitingListAccess ? 1 : 0));
      if (Number(levelCount?.count || 0) + Number(manualLevel?.filled || 0) + waitingLevelFilled >= quotaDefinition.quota) {
        throw new RegistrationQuotaFullError(values.jenjang, null, quotaDefinition.quota);
      }

      if (quotaDefinition.genderQuotas) {
        const genderQuota = quotaDefinition.genderQuotas[values.jenis_kelamin as keyof typeof quotaDefinition.genderQuotas];
        if (genderQuota) {
          const [genderCount] = await tx
            .select({ count: sql<number>`count(*)` })
            .from(pendaftarTable)
            .where(pendaftarColumns.has("status_pendaftaran") ? and(
              eq(pendaftarTable.jenjang, values.jenjang),
              eq(pendaftarTable.jenis_kelamin, values.jenis_kelamin),
              ne(pendaftarTable.status_pendaftaran, "Pindahan"),
            ) : and(
              eq(pendaftarTable.jenjang, values.jenjang),
              eq(pendaftarTable.jenis_kelamin, values.jenis_kelamin),
            ));
          const [manualGender] = tables.has("registration_quota_adjustment")
            ? await tx
                .select({ filled: registrationQuotaAdjustmentTable.filled })
                .from(registrationQuotaAdjustmentTable)
                .where(eq(
                  registrationQuotaAdjustmentTable.scope,
                  adjustmentScope(values.jenjang, values.jenis_kelamin),
                ))
            : [];
          const [waitingGender] = tables.has("waiting_list")
            ? await tx
                .select({ count: sql<number>`count(*)` })
                .from(waitingListTable)
                .where(and(
                  eq(waitingListTable.jenjang, values.jenjang),
                  eq(waitingListTable.jenis_kelamin, values.jenis_kelamin),
                  eq(waitingListTable.status, "active"),
                ))
            : [];
          const waitingGenderFilled = Math.max(0, Number(waitingGender?.count || 0) - (hasWaitingListAccess ? 1 : 0));
          if (Number(genderCount?.count || 0) + Number(manualGender?.filled || 0) + waitingGenderFilled >= genderQuota) {
            throw new RegistrationQuotaFullError(values.jenjang, values.jenis_kelamin, genderQuota);
          }
        }
      }
    }

    const [inserted] = await tx
      .insert(pendaftarTable)
      .values(compatibleValues)
      .returning({ id: pendaftarTable.id });

    if (!inserted) {
      throw new Error("Pendaftar tidak berhasil dibuat.");
    }

    if (files.length) {
      if (!tables.has("application_file")) {
        const error = new Error("Tabel penyimpanan berkas belum tersedia.");
        Object.assign(error, { code: "42P01" });
        throw error;
      }
      await tx.insert(applicationFileTable).values(files.map((file) => ({
        application_id: inserted.id,
        field: file.field,
        original_name: file.originalName,
        mime_type: file.mimeType || "application/octet-stream",
        data: file.data,
      })));
    }

    return inserted;
  });

  if (tables.has("committee_notification")) {
    try {
      await db.insert(committeeNotificationTable).values([
        {
          application_id: created.id,
          type: "new_application",
          title: "Pendaftar baru masuk",
          message: `${values.nama_calon} mengirim pengajuan baru.`,
          jenjang: values.jenjang,
        },
        {
          application_id: created.id,
          type: "document_review",
          title: "Berkas perlu diperiksa",
          message: `Periksa kelengkapan berkas ${values.nama_calon}.`,
          jenjang: values.jenjang,
        },
        {
          application_id: created.id,
          type: "not_verified",
          title: "Pengajuan belum diverifikasi",
          message: `${values.nama_calon} menunggu verifikasi panitia.`,
          jenjang: values.jenjang,
        },
      ]);
    } catch (error) {
      logger.warn({ err: error, applicationId: created.id }, "Optional committee notifications could not be created");
    }
  }

  return created;
}

export async function updatePendaftar(
  id: number,
  values: InsertPendaftar,
  files: ApplicationFileInput[] = [],
) {
  const current = await getPendaftar(id);
  if (!current) return null;
  const { pendaftarColumns, tables } = await getSchemaMetadata();
  const isTransfer = isTransferRegistration(values.status_pendaftaran, values.jenjang);
  if (isTransfer && (!pendaftarColumns.has("status_pendaftaran") || !pendaftarColumns.has("kelas_tujuan"))) {
    throw new RegistrationSchemaOutOfDateError();
  }
  const compatibleValues = Object.fromEntries(
    Object.entries(values).filter(([key]) => pendaftarColumns.has(key)),
  ) as InsertPendaftar;
  const updateValues = {
    ...compatibleValues,
    status: pendaftarColumns.has("status") ? "Baru" : undefined,
    catatan_perbaikan: pendaftarColumns.has("catatan_perbaikan") ? null : undefined,
  };

  const updated = await db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(2027202701)`);
    const quotaDefinition = isTransferRegistration(values.status_pendaftaran, values.jenjang)
      ? undefined
      : getQuotaDefinition(values.jenjang);
    if (quotaDefinition?.quota !== null && quotaDefinition?.quota !== undefined) {
      const [levelCount] = await tx
        .select({ count: sql<number>`count(*)` })
        .from(pendaftarTable)
        .where(pendaftarColumns.has("status_pendaftaran") ? and(
          eq(pendaftarTable.jenjang, values.jenjang),
          ne(pendaftarTable.status_pendaftaran, "Pindahan"),
          sql`${pendaftarTable.id} <> ${id}`,
        ) : and(
          eq(pendaftarTable.jenjang, values.jenjang),
          sql`${pendaftarTable.id} <> ${id}`,
        ));
      const [manualLevel] = tables.has("registration_quota_adjustment")
        ? await tx
            .select({ filled: registrationQuotaAdjustmentTable.filled })
            .from(registrationQuotaAdjustmentTable)
            .where(eq(registrationQuotaAdjustmentTable.scope, adjustmentScope(values.jenjang, null)))
        : [];
      if (Number(levelCount?.count || 0) + Number(manualLevel?.filled || 0) >= quotaDefinition.quota) {
        throw new RegistrationQuotaFullError(values.jenjang, null, quotaDefinition.quota);
      }
      if (quotaDefinition.genderQuotas) {
        const genderQuota = quotaDefinition.genderQuotas[values.jenis_kelamin as keyof typeof quotaDefinition.genderQuotas];
        if (genderQuota) {
          const [genderCount] = await tx
            .select({ count: sql<number>`count(*)` })
            .from(pendaftarTable)
            .where(pendaftarColumns.has("status_pendaftaran") ? and(
              eq(pendaftarTable.jenjang, values.jenjang),
              eq(pendaftarTable.jenis_kelamin, values.jenis_kelamin),
              ne(pendaftarTable.status_pendaftaran, "Pindahan"),
              sql`${pendaftarTable.id} <> ${id}`,
            ) : and(
              eq(pendaftarTable.jenjang, values.jenjang),
              eq(pendaftarTable.jenis_kelamin, values.jenis_kelamin),
              sql`${pendaftarTable.id} <> ${id}`,
            ));
          const [manualGender] = tables.has("registration_quota_adjustment")
            ? await tx
                .select({ filled: registrationQuotaAdjustmentTable.filled })
                .from(registrationQuotaAdjustmentTable)
                .where(eq(
                  registrationQuotaAdjustmentTable.scope,
                  adjustmentScope(values.jenjang, values.jenis_kelamin),
                ))
            : [];
          if (Number(genderCount?.count || 0) + Number(manualGender?.filled || 0) >= genderQuota) {
            throw new RegistrationQuotaFullError(values.jenjang, values.jenis_kelamin, genderQuota);
          }
        }
      }
    }

    const [item] = await tx
      .update(pendaftarTable)
      .set(updateValues)
      .where(eq(pendaftarTable.id, id))
      .returning({ id: pendaftarTable.id, status: pendaftarTable.status });

    if (!item) return null;
    if (files.length) {
      if (!tables.has("application_file")) {
        throw new Error("Tabel berkas pendaftaran belum tersedia.");
      }
      for (const file of files) {
        await tx.delete(applicationFileTable).where(and(
          eq(applicationFileTable.application_id, id),
          eq(applicationFileTable.field, file.field),
        ));
        await tx.insert(applicationFileTable).values({
          application_id: id,
          field: file.field,
          original_name: file.originalName,
          mime_type: file.mimeType || "application/octet-stream",
          data: file.data,
        });
      }
    }
    if (tables.has("application_status_history")) {
      await tx.insert(applicationStatusHistoryTable).values({
        application_id: id,
        previous_status: current.status,
        next_status: "Baru",
        changed_by: "public-resubmission",
      });
    }
    return item;
  });

  if (updated && tables.has("committee_notification")) {
    try {
      await db.insert(committeeNotificationTable).values({
        application_id: id,
        type: "status_changed",
        title: "Perbaikan data diterima",
        message: `${values.nama_calon} mengirim ulang data untuk diperiksa.`,
        jenjang: values.jenjang,
      });
    } catch (error) {
      logger.warn({ err: error, applicationId: id }, "Optional resubmission notification could not be created");
    }
  }
  return updated;
}

export async function listPendaftar(filters: {
  search?: string;
  jenjang?: string;
  status?: string;
  from?: string;
  to?: string;
  allowedJenjang?: readonly string[];
}) {
  return queryApplicationList(filters);
}

function buildApplicationConditions(filters: {
  search?: string;
  jenjang?: string;
  status?: string;
  from?: string;
  to?: string;
  allowedJenjang?: readonly string[];
}) {
  const conditions = [];
  const search = filters.search?.trim();

  if (search) {
    const searchConditions = [
      ilike(pendaftarTable.nama_calon, `%${search}%`),
      sql`CAST(${pendaftarTable.id} AS TEXT) ILIKE ${`%${search}%`}`,
      ilike(pendaftarTable.nama_sekolah_asal, `%${search}%`),
      ilike(pendaftarTable.nomor_hp_orangtua, `%${search}%`),
    ];
    conditions.push(or(...searchConditions));
  }

  if (filters.jenjang && filters.jenjang !== "Semua") {
    conditions.push(eq(pendaftarTable.jenjang, filters.jenjang));
  }

  if (filters.status && filters.status !== "Semua") {
    conditions.push(eq(pendaftarTable.status, filters.status));
  }

  if (filters.allowedJenjang?.length) {
    conditions.push(inArray(pendaftarTable.jenjang, [...filters.allowedJenjang]));
  }

  if (filters.from) conditions.push(sql`${pendaftarTable.created_at} >= ${new Date(`${filters.from}T00:00:00.000Z`)}`);
  if (filters.to) {
    const end = new Date(`${filters.to}T00:00:00.000Z`);
    end.setUTCDate(end.getUTCDate() + 1);
    conditions.push(sql`${pendaftarTable.created_at} < ${end}`);
  }

  return conditions;
}

function isMissingSchemaColumn(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /column .* does not exist/i.test(message);
}

async function queryApplicationList(
  filters: {
    search?: string;
    jenjang?: string;
    status?: string;
    from?: string;
    to?: string;
    allowedJenjang?: readonly string[];
  },
) {
  const conditions = buildApplicationConditions(filters);
  const where = conditions.length ? and(...conditions) : undefined;
  const items = await db
    .select({
      id: pendaftarTable.id,
      nama_calon: pendaftarTable.nama_calon,
      jenjang: pendaftarTable.jenjang,
      status_pendaftaran: pendaftarTable.status_pendaftaran,
      kelas_tujuan: pendaftarTable.kelas_tujuan,
      nama_sekolah_asal: pendaftarTable.nama_sekolah_asal,
      email: pendaftarTable.email,
      status: pendaftarTable.status,
      created_at: pendaftarTable.created_at,
    })
    .from(pendaftarTable)
    .where(where)
    .orderBy(desc(pendaftarTable.created_at), desc(pendaftarTable.id));

  return { items, total: items.length };
}

export async function getPendaftar(id: number) {
  try {
    const [item] = await db
      .select()
      .from(pendaftarTable)
      .where(eq(pendaftarTable.id, id))
      .limit(1);
    return item;
  } catch (error) {
    if (!isMissingSchemaColumn(error)) throw error;
    const result = await db.execute(sql`
      SELECT *
      FROM "pendaftar"
      WHERE "id" = ${id}
      LIMIT 1
    `);
    const [legacyItem] = result.rows as Array<Record<string, unknown>>;
    if (!legacyItem) return undefined;
    return {
      ...legacyItem,
      nik_ayah: legacyItem.nik_ayah ?? legacyItem.nik_orangtua ?? null,
      nik_ibu: legacyItem.nik_ibu ?? null,
    } as Pendaftar;
  }
}

export async function getPublicPendaftarStatus(id: number) {
  try {
    const [item] = await db
      .select({
        id: pendaftarTable.id,
        nama_calon: pendaftarTable.nama_calon,
        jenjang: pendaftarTable.jenjang,
        status: pendaftarTable.status,
        created_at: pendaftarTable.created_at,
        catatan_perbaikan: pendaftarTable.catatan_perbaikan,
      })
      .from(pendaftarTable)
      .where(eq(pendaftarTable.id, id))
      .limit(1);
    return item;
  } catch (error) {
    if (!isMissingSchemaColumn(error)) throw error;
    const result = await db.execute(sql`
      SELECT id, nama_calon, jenjang, status, created_at
      FROM "pendaftar"
      WHERE id = ${id}
      LIMIT 1
    `);
    const [legacyItem] = result.rows as Array<Record<string, unknown>>;
    return legacyItem
      ? {
          id: Number(legacyItem.id),
          nama_calon: String(legacyItem.nama_calon ?? ""),
          jenjang: String(legacyItem.jenjang ?? ""),
          status: String(legacyItem.status ?? "Baru"),
          created_at: legacyItem.created_at,
          catatan_perbaikan: null,
        }
      : undefined;
  }
}

function resolveStoredUploadForDeletion(relativePath: unknown): string | null {
  return resolveStoredUpload(relativePath);
}

export async function deletePendaftar(id: number, deletedBy: string) {
  const application = await getPendaftar(id);
  if (!application) return null;

  const files = storedDocumentFields
    .map((field) => resolveStoredUploadForDeletion(application[field]))
    .filter((filePath): filePath is string => Boolean(filePath));
  const { tables } = await getSchemaMetadata();

  await db.transaction(async (tx) => {
    if (tables.has("committee_notification")) {
      await tx.delete(committeeNotificationTable)
        .where(eq(committeeNotificationTable.application_id, id));
    }
    if (tables.has("application_status_history")) {
      await tx.delete(applicationStatusHistoryTable)
        .where(eq(applicationStatusHistoryTable.application_id, id));
    }
    if (tables.has("committee_audit_log")) {
      await tx.insert(committeeAuditLogTable).values({
        username: deletedBy,
        action: "application_delete",
        application_id: id,
        details: `Menghapus pendaftar #${id}.`,
      });
    }

    const [deleted] = await tx.delete(pendaftarTable)
      .where(eq(pendaftarTable.id, id))
      .returning({ id: pendaftarTable.id });
    if (!deleted) throw new Error("Pendaftar tidak ditemukan.");
  });

  let filesRemoved = 0;
  for (const filePath of files) {
    try {
      await unlink(filePath);
      filesRemoved += 1;
    } catch (error) {
      const code = error && typeof error === "object" && "code" in error
        ? (error as { code?: unknown }).code
        : undefined;
      if (code !== "ENOENT") {
        logger.warn({ err: error, filePath }, "Berkas pendaftar tidak dapat dihapus setelah data dihapus");
      }
    }
  }

  return { id, filesRemoved };
}

export async function updatePendaftarStatus(
  id: number,
  status: string,
  changedBy: string,
  correctionNote?: string | null,
) {
  const current = await getPendaftar(id);
  if (!current) return current;
  const { tables, pendaftarColumns } = await getSchemaMetadata();
  const updateValues = {
    status,
    ...(pendaftarColumns.has("catatan_perbaikan")
      ? {
          catatan_perbaikan: status === "Perlu Perbaikan Data"
            ? (correctionNote?.trim() || null)
            : null,
        }
      : {}),
  };
  const [item] = await db
    .update(pendaftarTable)
    .set(updateValues)
    .where(eq(pendaftarTable.id, id))
    .returning({
      id: pendaftarTable.id,
      status: pendaftarTable.status,
    });
  if (item && current.status !== status) {
    if (tables.has("application_status_history")) {
      try {
        await db.insert(applicationStatusHistoryTable).values({
          application_id: id,
          previous_status: current.status,
          next_status: status,
          changed_by: changedBy,
        });
      } catch (error) {
        logger.warn({ err: error, applicationId: id }, "Optional application status history could not be created");
      }
    }
    if (tables.has("committee_audit_log")) {
      try {
        await recordCommitteeAudit({
          username: changedBy,
          action: "status_change",
          applicationId: id,
          details: `${current.status} → ${status}`,
        });
      } catch (error) {
        logger.warn({ err: error, applicationId: id }, "Optional committee audit entry could not be created");
      }
    }
    if (tables.has("committee_notification")) {
      try {
        await db.insert(committeeNotificationTable).values({
          application_id: id,
          type: status === "Observasi" ? "observation" : "status_changed",
          title: status === "Observasi" ? "Pengajuan masuk tahap observasi" : "Status pengajuan berubah",
          message: `${current.nama_calon}: ${current.status} → ${status}.`,
          jenjang: current.jenjang,
        });
      } catch (error) {
        logger.warn({ err: error, applicationId: id }, "Optional committee notification could not be created");
      }
    }
  }
  return item;
}

export async function recordCommitteeAudit(input: {
  username: string;
  action: string;
  applicationId?: number;
  details?: string;
}) {
  const { tables } = await getSchemaMetadata();
  if (!tables.has("committee_audit_log")) return;
  await db.insert(committeeAuditLogTable).values({
    username: input.username,
    action: input.action,
    application_id: input.applicationId,
    details: input.details,
  });
}

export async function listNotifications(username: string, allowedJenjang: readonly string[], limit = 30) {
  const { tables } = await getSchemaMetadata();
  if (!tables.has("committee_notification") || !tables.has("committee_notification_read")) return [];
  const rows = await db
    .select({
      id: committeeNotificationTable.id,
      application_id: committeeNotificationTable.application_id,
      type: committeeNotificationTable.type,
      title: committeeNotificationTable.title,
      message: committeeNotificationTable.message,
      jenjang: committeeNotificationTable.jenjang,
      created_at: committeeNotificationTable.created_at,
      read_at: committeeNotificationReadTable.read_at,
       nama_calon: pendaftarTable.nama_calon,
    })
    .from(committeeNotificationTable)
    .leftJoin(
      committeeNotificationReadTable,
      and(
        eq(committeeNotificationReadTable.notification_id, committeeNotificationTable.id),
        eq(committeeNotificationReadTable.username, username),
      ),
    )
    .leftJoin(pendaftarTable, eq(pendaftarTable.id, committeeNotificationTable.application_id))
    .where(inArray(committeeNotificationTable.jenjang, [...allowedJenjang]))
    .orderBy(desc(committeeNotificationTable.created_at))
    .limit(limit);
  return rows.map((row) => ({ ...row, read: Boolean(row.read_at) }));
}

export async function markNotificationRead(notificationId: number, username: string) {
  const { tables } = await getSchemaMetadata();
  if (!tables.has("committee_notification_read")) return;
  await db.insert(committeeNotificationReadTable)
    .values({ notification_id: notificationId, username })
    .onConflictDoNothing();
}

export async function markAllNotificationsRead(username: string, allowedJenjang: readonly string[]) {
  const { tables } = await getSchemaMetadata();
  if (!tables.has("committee_notification") || !tables.has("committee_notification_read")) return 0;
  const unread = await db
    .select({ id: committeeNotificationTable.id })
    .from(committeeNotificationTable)
    .leftJoin(
      committeeNotificationReadTable,
      and(
        eq(committeeNotificationReadTable.notification_id, committeeNotificationTable.id),
        eq(committeeNotificationReadTable.username, username),
      ),
    )
    .where(and(
      inArray(committeeNotificationTable.jenjang, [...allowedJenjang]),
      sql`${committeeNotificationReadTable.id} IS NULL`,
    ));
  for (const item of unread) await markNotificationRead(item.id, username);
  return unread.length;
}

export async function listMasterPendaftar(filters: {
  search?: string;
  jenjang?: string;
  status?: string;
  from?: string;
  to?: string;
  allowedJenjang?: readonly string[];
}) {
  const rows = await db
    .select()
    .from(pendaftarTable)
    .where((() => {
      const conditions = buildApplicationConditions(filters);
      return conditions.length ? and(...conditions) : undefined;
    })())
    .orderBy(desc(pendaftarTable.created_at), desc(pendaftarTable.id));
  return rows;
}

export async function getObservationRows(filters: {
  jenjang?: string;
  status?: string;
  from?: string;
  to?: string;
  search?: string;
  allowedJenjang?: readonly string[];
}) {
  const rows = await db
    .select({
       id: pendaftarTable.id,
      nama_calon: pendaftarTable.nama_calon,
      jenjang: pendaftarTable.jenjang,
      jenis_kelamin: pendaftarTable.jenis_kelamin,
      tanggal_lahir: pendaftarTable.tanggal_lahir,
      nama_sekolah_asal: pendaftarTable.nama_sekolah_asal,
      alamat_domisili: pendaftarTable.alamat_domisili,
      status: pendaftarTable.status,
      created_at: pendaftarTable.created_at,
      foto_3x4_path: pendaftarTable.foto_3x4_path,
      akte_lahir_path: pendaftarTable.akte_lahir_path,
      kartu_keluarga_path: pendaftarTable.kartu_keluarga_path,
      ktp_orangtua_path: pendaftarTable.ktp_orangtua_path,
      bukti_bayar_path: pendaftarTable.bukti_bayar_path,
    })
    .from(pendaftarTable)
    .where((() => {
      const conditions = buildApplicationConditions(filters);
      return conditions.length ? and(...conditions) : undefined;
    })())
    .orderBy(desc(pendaftarTable.created_at));
  return rows;
}