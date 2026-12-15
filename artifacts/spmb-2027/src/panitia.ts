import "./panitia-dashboard.css";
import schoolLogoUrl from "../../../lib/logo tisa.png";

type ApplicationListItem = {
  id: number;
  nama_calon: string;
  jenjang: string;
  status_pendaftaran: string;
  kelas_tujuan: string | null;
  nama_sekolah_asal: string;
  email: string;
  status: string;
  created_at: string;
};

type ApplicationFile = {
  field: string;
  label: string;
  url: string;
  available: boolean;
};

type ApplicationDetail = ApplicationListItem & Record<string, unknown> & {
  files: ApplicationFile[];
};

type AuthUser = {
  username: string;
  label: string;
  allowedJenjang: string[];
};

type AdminNotification = {
  id: number;
  application_id: number | null;
  type: string;
  title: string;
  message: string;
  jenjang: string;
  created_at: string;
  read: boolean;
  nama_calon: string | null;
};

type ObservationResponse = {
  jenjang: string;
  total: number;
  counts: Record<string, number>;
  incompleteDocuments: number;
  trends: Array<{ date: string; count: number }>;
  breakdowns: {
    jenisKelamin: Record<string, number>;
    kelompokUsia: Record<string, number>;
    asalSekolah: Record<string, number>;
    status: Record<string, number>;
    kelengkapan: { lengkap: number; belumLengkap: number };
  };
};

type RegistrationQuotaGender = {
  jenisKelamin: string;
  quota: number;
  registeredFilled: number;
  manualFilled: number;
  waitingFilled: number;
  filled: number;
  remaining: number;
  isFull: boolean;
};

type RegistrationQuota = {
  jenjang: string;
  quota: number | null;
  registeredFilled: number;
  manualFilled: number;
  waitingFilled: number;
  filled: number;
  remaining: number | null;
  isFull: boolean;
  gender: RegistrationQuotaGender[] | null;
};

type RegistrationQuotaSummary = {
  levels: RegistrationQuota[];
  updatedAt: string;
};

type RegistrationQuotaAdjustment = {
  jenjang: string;
  jenisKelamin: string | null;
  filled: number;
};

type WaitingListMatch = {
  waitingListId: number;
  applicationId: number;
  waitingName: string;
  applicationName: string;
  jenjang: string;
  confidence: number;
  reason: string;
  source: "ai" | "heuristic";
};

type WaitingListItem = {
  id: number;
  nama: string;
  jenjang: string;
  jenis_kelamin: string | null;
  catatan: string | null;
  created_at: string;
  added_by: string;
  matches: WaitingListMatch[];
};

type SubmissionMonitoringResponse = {
  startedAt: string;
  attempts: number;
  successes: number;
  failures: number;
  failureRate: number;
  lastSuccessAt: string | null;
  lastFailureAt: string | null;
  failuresByReason: Record<string, number>;
  recentFailures: Array<{ occurredAt: string; stage: string; reason: string; status: number; jenjang?: string }>;
};

type MasterApplication = ApplicationDetail;

const statusChoices = ["Perlu Perbaikan Data", "Lolos Verifikasi Berkas", "Observasi", "Lolos Observasi", "Diterima"];
const bulkStatusChoices = statusChoices.filter((status) => status !== "Perlu Perbaikan Data");
const statuses = ["Baru", ...statusChoices];
const rootElement = document.getElementById("root");

if (!rootElement) throw new Error("Elemen root tidak ditemukan.");
const root = rootElement;

function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function formatDate(value: unknown): string {
  if (!value) return "—";
  const date = new Date(String(value));
  return Number.isNaN(date.getTime())
    ? String(value)
    : new Intl.DateTimeFormat("id-ID", {
        day: "numeric",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      }).format(date);
}

function applicationNumber(id: number): string {
  return `SPMB-${String(id).padStart(6, "0")}`;
}

function statusClass(status: string): string {
  return status.toLowerCase().replaceAll(" ", "-");
}

function committeeThemeForUser(user: AuthUser): string {
  if (user.username.toLowerCase() === "admin") return "admin";
  if (user.allowedJenjang.includes("SMP")) return "smp";
  if (user.allowedJenjang.includes("SD")) return "sd";
  if (user.allowedJenjang.some((level) => ["Playgroup", "Daycare", "TK-A", "TK-B"].includes(level))) return "pgtk";
  return "default";
}

function applyCommitteeTheme(user: AuthUser): void {
  const shell = document.querySelector<HTMLElement>(".decision-desk-shell");
  if (shell) shell.dataset.theme = committeeThemeForUser(user);
}

async function requestJSON<T>(url: string, options?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...options,
    headers: {
      Accept: "application/json",
      ...(options?.body ? { "Content-Type": "application/json" } : {}),
      ...options?.headers,
    },
  });
  const payload = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) throw new Error(payload.error || "Permintaan belum dapat diproses.");
  return payload;
}

function renderLogin(errorMessage = "") {
  root.innerHTML = `
    <div class="committee-auth-shell">
      <header class="committee-topbar">
        <a class="brand" href="/" aria-label="Kembali ke formulir SPMB">
          <span class="brand-mark"><img src="${schoolLogoUrl}" alt="Logo TISA Islamic School" /></span>
          <span class="brand-copy"><span class="brand-name">SPMB TISA</span><span class="brand-sub">Panel panitia</span></span>
        </a>
        <a class="back-link" href="/">Kembali ke formulir</a>
      </header>
      <main class="committee-auth-main">
        <div class="committee-auth-ornament" aria-hidden="true"><img src="${schoolLogoUrl}" alt="" /><small>2027 / 2028</small></div>
        <section class="committee-auth-card">
          <p class="eyebrow">Akses internal · panitia</p>
          <h1>Login <em>panitia.</em></h1>
          <p class="auth-lede">Masuk untuk meninjau dan mengelola data pendaftar.</p>
          <form id="committee-login-form" class="committee-login-form">
            <label for="committee-username">Username</label>
            <input id="committee-username" name="username" type="text" autocomplete="username" placeholder="Masukkan username" required />
            <label for="committee-password">Password</label>
            <input id="committee-password" name="password" type="password" autocomplete="current-password" placeholder="Masukkan password" required />
            ${errorMessage ? `<p class="auth-error" role="alert">${escapeHtml(errorMessage)}</p>` : ""}
            <button type="submit" class="auth-submit">Masuk ke panel <span aria-hidden="true">→</span></button>
          </form>
          <p class="auth-note">Gunakan akun panitia yang telah diberikan oleh administrator.</p>
        </section>
      </main>
      <footer class="footer committee-footer"><p>SPMB 2027/2028 · Panel panitia</p><span class="footer-code">INTERNAL / 01</span></footer>
    </div>
  `;

  const form = document.getElementById("committee-login-form") as HTMLFormElement;
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = form.querySelector("button");
    const username = (form.elements.namedItem("username") as HTMLInputElement).value;
    const password = (form.elements.namedItem("password") as HTMLInputElement).value;
    if (button) {
      button.disabled = true;
      button.innerHTML = "Memeriksa…";
    }
    try {
      const result = await requestJSON<{ user: AuthUser }>("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ username, password }),
      });
      renderDashboard(result.user);
    } catch (error) {
      renderLogin(error instanceof Error ? error.message : "Login belum berhasil.");
    }
  });
}

function field(label: string, value: unknown, className = "") {
  return `<div class="detail-field ${className}"><dt>${label}</dt><dd>${escapeHtml(value || "—")}</dd></div>`;
}

function renderLegacyDashboard(user: AuthUser) {
  const allowedLevels = user.allowedJenjang;
  root.innerHTML = `
  <div class="committee-shell">
    <header class="committee-topbar">
      <a class="brand" href="/" aria-label="Kembali ke formulir SPMB">
        <span class="brand-mark"><img src="${schoolLogoUrl}" alt="Logo TISA Islamic School" /></span>
        <span class="brand-copy"><span class="brand-name">SPMB TISA</span><span class="brand-sub">Panel panitia</span></span>
      </a>
      <div class="committee-topbar-actions">
        <span class="committee-user"><strong>${escapeHtml(user.username)}</strong><small>${escapeHtml(user.label)}</small></span>
        <button class="logout-button" id="logout-button" type="button">Keluar</button>
        <a class="back-link" href="/">Kembali ke formulir</a>
      </div>
    </header>

    <main class="committee-main">
      <section class="committee-intro">
        <div>
          <p class="eyebrow">Panel pengelolaan · 2027 / 2028</p>
          <h1>Panel <em>panitia.</em></h1>
        </div>
        <div class="committee-intro-mark" aria-label="TISA Islamic School"><img src="${schoolLogoUrl}" alt="Logo TISA Islamic School" /><small>Internal</small></div>
      </section>

      <section class="committee-stats" aria-label="Ringkasan pendaftaran">
        <div class="committee-stat"><span>Total pengajuan</span><strong id="total-count">—</strong><small>Semua jenjang</small></div>
        <div class="committee-stat"><span>Menunggu tinjauan</span><strong id="new-count">—</strong><small>Status baru</small></div>
        <div class="committee-stat"><span>Diterima</span><strong id="accepted-count">—</strong><small>Siap ditindaklanjuti</small></div>
      </section>

      <section class="committee-workspace">
        <div class="committee-list-panel">
          <div class="list-panel-heading">
            <div><p class="eyebrow">Pengajuan masuk</p><h2>Daftar pendaftar</h2></div>
            <span class="list-count" id="list-count">—</span>
          </div>
          <form class="committee-toolbar" id="committee-filter-form">
            <label class="search-field">
              <span class="sr-only">Cari nama atau nomor pengajuan</span>
              <span class="search-icon" aria-hidden="true">⌕</span>
              <input id="search-input" type="search" placeholder="Cari nama atau nomor pengajuan" autocomplete="off" />
            </label>
            <label class="filter-field">
              <span class="sr-only">Filter jenjang</span>
              <select id="level-filter">
                <option value="Semua">Semua jenjang</option>
                ${allowedLevels.map((level) => `<option value="${escapeHtml(level)}">${escapeHtml(level)}</option>`).join("")}
              </select>
            </label>
            <label class="filter-field">
              <span class="sr-only">Filter status</span>
              <select id="status-filter">
                <option value="Semua">Semua status</option>
                ${statuses.map((status) => `<option value="${status}">${status}</option>`).join("")}
              </select>
            </label>
            <button class="refresh-button" type="submit">Terapkan</button>
          </form>
          <div class="bulk-status-toolbar" id="bulk-status-toolbar" hidden>
            <label class="bulk-select-all"><input id="select-all-applications" type="checkbox" /><span>Pilih semua hasil</span></label>
            <span class="bulk-selected-count" id="selected-application-count">0 dipilih</span>
            <label class="bulk-status-field"><span>Ubah status menjadi</span><select id="bulk-status-select"><option value="">Pilih status…</option>${bulkStatusChoices.map((status) => `<option value="${escapeHtml(status)}">${escapeHtml(status)}</option>`).join("")}</select></label>
            <button class="bulk-status-button" id="bulk-status-button" type="button" disabled>Ubah status terpilih</button>
          </div>
          <div class="committee-list" id="application-list" aria-live="polite" aria-busy="false"></div>
        </div>

        <aside class="committee-detail-panel" id="detail-panel" aria-live="polite">
          <div class="detail-empty">
            <span class="detail-empty-mark" aria-hidden="true">01</span>
            <h2>Pilih satu pengajuan</h2>
            <p>Detail calon peserta didik dan dokumen pendukung akan muncul di sini setelah Anda memilih dari daftar.</p>
          </div>
        </aside>
      </section>
    </main>
    <footer class="footer committee-footer"><p>SPMB 2027/2028 · Panel panitia</p><span class="footer-code">INTERNAL / 01</span></footer>
  </div>
`;

const listElement = document.getElementById("application-list") as HTMLDivElement;
const detailElement = document.getElementById("detail-panel") as HTMLElement;
const filterForm = document.getElementById("committee-filter-form") as HTMLFormElement;
const searchInput = document.getElementById("search-input") as HTMLInputElement;
const levelFilter = document.getElementById("level-filter") as HTMLSelectElement;
const statusFilter = document.getElementById("status-filter") as HTMLSelectElement;
const bulkStatusToolbar = document.getElementById("bulk-status-toolbar") as HTMLDivElement;
const selectAllApplications = document.getElementById("select-all-applications") as HTMLInputElement;
const selectedApplicationCount = document.getElementById("selected-application-count") as HTMLSpanElement;
const bulkStatusSelect = document.getElementById("bulk-status-select") as HTMLSelectElement;
const bulkStatusButton = document.getElementById("bulk-status-button") as HTMLButtonElement;
let visibleApplicationIds: number[] = [];
const selectedApplicationIds = new Set<number>();

function setListMessage(message: string, variant = "") {
  listElement.innerHTML = `<div class="list-message ${variant}"><span aria-hidden="true">—</span><p>${escapeHtml(message)}</p></div>`;
}

function renderStats(items: ApplicationListItem[], total: number) {
  const totalElement = document.getElementById("total-count");
  const newElement = document.getElementById("new-count");
  const acceptedElement = document.getElementById("accepted-count");
  if (totalElement) totalElement.textContent = String(total);
  if (newElement) newElement.textContent = String(items.filter((item) => item.status === "Baru").length);
  if (acceptedElement) acceptedElement.textContent = String(items.filter((item) => item.status === "Diterima").length);
}

function syncBulkStatusToolbar(): void {
  const visibleIds = new Set(visibleApplicationIds);
  const selectedVisibleCount = [...selectedApplicationIds].filter((id) => visibleIds.has(id)).length;
  const hasVisibleItems = visibleApplicationIds.length > 0;
  bulkStatusToolbar.hidden = !hasVisibleItems;
  selectedApplicationCount.textContent = `${selectedVisibleCount} dipilih`;
  selectAllApplications.checked = hasVisibleItems && selectedVisibleCount === visibleApplicationIds.length;
  selectAllApplications.indeterminate = selectedVisibleCount > 0 && selectedVisibleCount < visibleApplicationIds.length;
  bulkStatusButton.disabled = selectedVisibleCount === 0 || !bulkStatusSelect.value;
}

function renderList(items: ApplicationListItem[], total: number) {
  renderStats(items, total);
  visibleApplicationIds = items.map((item) => item.id);
  selectedApplicationIds.clear();
  const countElement = document.getElementById("list-count");
  if (countElement) countElement.textContent = `${total} pengajuan`;
  if (!items.length) {
    setListMessage("Belum ada pengajuan yang sesuai dengan pencarian.", "is-empty");
    syncBulkStatusToolbar();
    return;
  }

  listElement.innerHTML = items.map((item) => `
    <div class="application-row" role="button" tabindex="0" data-application-id="${item.id}">
       <input class="application-select" type="checkbox" data-select-application-id="${item.id}" aria-label="Pilih ${escapeHtml(item.nama_calon)}" />
      <span class="application-avatar">${escapeHtml(item.nama_calon.slice(0, 1).toUpperCase())}</span>
      <span class="application-row-main">
        <strong>${escapeHtml(item.nama_calon)}</strong>
        <small>${escapeHtml(applicationNumber(item.id))} · ${escapeHtml(item.jenjang)} · ${escapeHtml(item.nama_sekolah_asal)}</small>
      </span>
      <span class="application-row-side">
        <span class="status-badge status-${escapeHtml(statusClass(item.status))}">${escapeHtml(item.status)}</span>
        <small>${escapeHtml(formatDate(item.created_at))}</small>
      </span>
      <span class="row-chevron" aria-hidden="true">→</span>
    </div>
  `).join("");

  listElement.querySelectorAll<HTMLElement>("[data-application-id]").forEach((row) => {
    const openDetail = (event: Event) => {
      if ((event.target as HTMLElement).closest("[data-select-application-id]")) return;
      void loadDetail(Number(row.dataset.applicationId));
    };
    row.addEventListener("click", openDetail);
    row.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        openDetail(event);
      }
    });
  });
  listElement.querySelectorAll<HTMLInputElement>("[data-select-application-id]").forEach((checkbox) => {
    checkbox.addEventListener("change", () => {
      const id = Number(checkbox.dataset.selectApplicationId);
      if (checkbox.checked) selectedApplicationIds.add(id);
      else selectedApplicationIds.delete(id);
      syncBulkStatusToolbar();
    });
  });
  syncBulkStatusToolbar();
}

async function loadList() {
  listElement.setAttribute("aria-busy", "true");
  setListMessage("Memuat pengajuan…");
  const params = new URLSearchParams();
  if (searchInput.value.trim()) params.set("q", searchInput.value.trim());
  if (levelFilter.value !== "Semua") params.set("jenjang", levelFilter.value);
  if (statusFilter.value !== "Semua") params.set("status", statusFilter.value);
  try {
    const result = await requestJSON<{ items: ApplicationListItem[]; total: number }>(`/api/applications?${params.toString()}`);
    renderList(result.items, result.total);
  } catch (error) {
    setListMessage(error instanceof Error ? error.message : "Daftar belum dapat dimuat.", "is-error");
  } finally {
    listElement.setAttribute("aria-busy", "false");
  }
}

function renderDetail(application: ApplicationDetail) {
  const documents = application.files.map((file) => file.available
    ? `<a class="document-link" href="${escapeHtml(file.url)}" target="_blank" rel="noreferrer"><span>${escapeHtml(file.label)}</span><small>Buka berkas →</small></a>`
    : `<div class="document-link is-unavailable"><span>${escapeHtml(file.label)}</span><small>Belum tersedia</small></div>`).join("");

  detailElement.innerHTML = `
    <div class="detail-scroll">
      <div class="detail-heading">
        <div><p class="eyebrow">Detail pengajuan</p><h2>${escapeHtml(application.nama_calon)}</h2><span class="detail-number">${escapeHtml(applicationNumber(application.id))} · Dikirim ${escapeHtml(formatDate(application.created_at))}</span></div>
        <span class="status-badge status-${escapeHtml(statusClass(application.status))}">${escapeHtml(application.status)}</span>
      </div>
      <div class="status-editor">
        <label for="application-status">Perbarui status</label>
        <select id="application-status">
          ${statuses.map((status) => `<option value="${status}" ${status === application.status ? "selected" : ""}>${status}</option>`).join("")}
        </select>
        <span class="status-feedback" id="status-feedback" aria-live="polite"></span>
      </div>
      <section class="detail-section"><h3>Calon peserta didik</h3><dl class="detail-grid">
        ${field("Nama lengkap", application.nama_calon)}${field("Nama panggilan", application.nama_panggilan)}${field("Jenjang", application.jenjang)}${field("Jenis kelamin", application.jenis_kelamin)}${field("Tempat, tanggal lahir", `${application.tempat_lahir || "—"}, ${application.tanggal_lahir || "—"}`)}${field("NISN", application.nisn)}${field("NIK anak", application.nik_anak)}${field("Alamat domisili", application.alamat_domisili, "span-2")}${field("Anak ke-", application.anak_ke)}${field("Jumlah saudara", application.jumlah_saudara)}${field("Status anak", application.status_anak)}${field("Agama", application.agama)}${field("Kewarganegaraan", application.warga_negara)}${field("Tinggi / berat", `${application.tinggi_badan || "—"} cm / ${application.berat_badan || "—"} kg`)}${field("Transportasi", application.transportasi)}${field("Jarak ke sekolah", application.jarak_sekolah)}${field("Riwayat penyakit", application.riwayat_penyakit, "span-2")}
      </dl></section>
      <section class="detail-section"><h3>Sekolah asal</h3><dl class="detail-grid">${field("Nama sekolah", application.nama_sekolah_asal, "span-2")}${field("Tahun lulus", application.tahun_lulus)}${field("Alamat sekolah", application.alamat_sekolah_asal, "span-2")}</dl></section>
      <section class="detail-section"><h3>Orang tua & wali</h3><dl class="detail-grid">${field("Nomor Kartu Keluarga", application.nomor_kk)}${field("NIK ayah", application.nik_ayah)}${field("Nomor WhatsApp orang tua", application.nomor_hp_orangtua)}${field("Email", application.email)}${field("Nama ayah", application.nama_ayah)}${field("TTL ayah", application.ttl_ayah)}${field("Pendidikan ayah", application.pendidikan_ayah)}${field("Pekerjaan ayah", application.pekerjaan_ayah)}${field("Penghasilan ayah", application.penghasilan_ayah)}${field("Instansi / jabatan ayah", application.instansi_jabatan_ayah)}${field("NIK ibu", application.nik_ibu)}${field("Nama ibu", application.nama_ibu)}${field("TTL ibu", application.ttl_ibu)}${field("Pendidikan ibu", application.pendidikan_ibu)}${field("Pekerjaan ibu", application.pekerjaan_ibu)}${field("Penghasilan ibu", application.penghasilan_ibu)}${field("Instansi / jabatan ibu", application.instansi_jabatan_ibu)}${field("Nama wali", application.nama_wali)}${field("Hubungan wali", application.hubungan_wali)}</dl></section>
      <section class="detail-section"><h3>Dokumen pendukung</h3><div class="document-list">${documents}</div></section>
    </div>
  `;

  document.getElementById("application-status")?.addEventListener("change", async (event) => {
    const select = event.currentTarget as HTMLSelectElement;
    const feedback = document.getElementById("status-feedback");
    select.disabled = true;
    if (feedback) feedback.textContent = "Menyimpan…";
    try {
      const result = await requestJSON<{ status: string }>(`/api/applications/${application.id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status: select.value }),
      });
      application.status = result.status;
      if (feedback) {
        feedback.textContent = "Tersimpan";
        feedback.className = "status-feedback is-success";
      }
      await loadList();
    } catch (error) {
      select.value = application.status;
      if (feedback) {
        feedback.textContent = error instanceof Error ? error.message : "Belum tersimpan";
        feedback.className = "status-feedback is-error";
      }
    } finally {
      select.disabled = false;
    }
  });
}

async function loadDetail(id: number) {
  detailElement.innerHTML = `<div class="detail-loading"><span class="loading-line"></span><span class="loading-line short"></span><span class="loading-line"></span><p>Memuat detail pengajuan…</p></div>`;
  try {
    const result = await requestJSON<ApplicationDetail>(`/api/applications/${id}`);
    renderDetail(result);
    detailElement.scrollIntoView({ behavior: "smooth", block: "start" });
  } catch (error) {
    detailElement.innerHTML = `<div class="detail-empty is-error"><span class="detail-empty-mark" aria-hidden="true">!</span><h2>Detail belum tersedia</h2><p>${escapeHtml(error instanceof Error ? error.message : "Detail belum dapat dimuat.")}</p></div>`;
  }
}

filterForm.addEventListener("submit", (event) => {
  event.preventDefault();
  void loadList();
});

document.getElementById("logout-button")?.addEventListener("click", async () => {
  await requestJSON("/api/auth/logout", { method: "POST" }).catch(() => undefined);
  renderLogin();
});

void loadList();
}

function renderDashboard(user: AuthUser) {
  const allowedLevels = user.allowedJenjang;
  let selectedId: number | null = null;
  let selectedApplication: ApplicationDetail | null = null;
  let visibleApplicationIds: number[] = [];
  const selectedApplicationIds = new Set<number>();
  let noticeTimer: number | undefined;

  root.innerHTML = `
    <div class="decision-desk-shell">
      <aside class="decision-rail" id="decision-rail">
        <div class="decision-rail-brand">
          <a class="decision-brand" href="/" aria-label="Kembali ke formulir SPMB">
            <span class="decision-brand-mark"><img src="${schoolLogoUrl}" alt="Logo TISA Islamic School" /></span>
            <span><span class="decision-brand-name">SPMB TISA</span><span class="decision-brand-sub">Panel panitia</span></span>
          </a>
          <button class="rail-close-button" id="rail-close-button" type="button" aria-label="Tutup navigasi">×</button>
        </div>
        <div class="decision-rail-section">
          <p class="decision-rail-label">Workspace</p>
          <nav class="decision-nav" aria-label="Navigasi panel panitia">
            <button class="decision-nav-item is-active" type="button" data-view="dashboard"><span aria-hidden="true">▦</span>Dashboard<i></i></button>
            <button class="decision-nav-item" type="button" data-view="applications"><span aria-hidden="true">▤</span>Data pendaftar</button>
            <button class="decision-nav-item" type="button" data-view="observations"><span aria-hidden="true">◌</span>Observasi per jenjang</button>
            <button class="decision-nav-item" type="button" data-view="master"><span aria-hidden="true">▥</span>Master data</button>
             ${user.username.toLowerCase() === "admin" ? '<button class="decision-nav-item" type="button" data-view="waiting-list"><span aria-hidden="true">◌</span>Waiting list</button>' : ""}
            <button class="decision-nav-item" type="button" data-view="notifications"><span aria-hidden="true">◔</span>Notifikasi<span class="nav-unread-count" id="nav-unread-count" hidden>0</span></button>
          </nav>
        </div>
        <div class="decision-rail-bottom">
          <div class="decision-profile">
            <span class="decision-profile-avatar">${escapeHtml(user.username.slice(0, 2).toUpperCase())}</span>
            <span><strong>${escapeHtml(user.label)}</strong><small>${escapeHtml(user.username)} · panitia</small></span>
          </div>
          <button class="decision-help-button" type="button" data-nav-message="Pusat panduan verifikasi dibuka."><span aria-hidden="true">?</span> Butuh bantuan?</button>
        </div>
      </aside>
      <button class="rail-scrim" id="rail-scrim" type="button" aria-label="Tutup menu"></button>

      <main class="decision-main">
        <header class="decision-header">
          <div class="decision-header-left">
            <button class="rail-menu-button" id="rail-menu-button" type="button" aria-label="Buka navigasi">☰</button>
            <div><p class="decision-kicker">Panitia</p><p class="decision-header-title">Panel panitia</p></div>
          </div>
          <div class="decision-header-actions">
            <span class="decision-date">PANEL INTERNAL · 2027 / 2028</span>
            <button class="decision-icon-button" id="notification-button" type="button" aria-label="Buka notifikasi">◔<i></i><b id="header-unread-count" hidden>0</b></button>
            <button class="decision-note-button" id="quick-master-button" type="button">Master data</button>
            <button class="decision-logout-button" id="logout-button" type="button">Keluar</button>
          </div>
        </header>

        <div class="decision-content">
          <section class="decision-briefing">
            <div class="decision-briefing-copy">
              <p class="decision-kicker decision-accent">Ringkasan pendaftaran</p>
              <h1>Tinjauan <em>pengajuan.</em></h1>
            </div>
            <div class="decision-forum-callout">
              <div><p class="decision-kicker">Status sesi</p><strong>Siap meninjau</strong><small>Ruang keputusan · akses ${escapeHtml(user.label)}</small></div>
              <span class="decision-completion-ring" id="completion-ring"><b id="completion-value">0%</b><small>diproses</small></span>
            </div>
          </section>

          <section class="decision-metrics" aria-label="Ringkasan pendaftaran">
            <button class="decision-metric" type="button" data-metric-status="Semua"><span>Total pengajuan<i></i></span><strong id="total-count">00</strong><small>Semua status</small></button>
            <button class="decision-metric" type="button" data-metric-status="Baru"><span>Perlu ditinjau<i class="is-coral"></i></span><strong id="new-count">00</strong><small>Status baru</small></button>
            <button class="decision-metric" type="button" data-metric-status="Lolos Verifikasi Berkas"><span>Lolos verifikasi<i class="is-gold"></i></span><strong id="ready-count">00</strong><small>Siap masuk tahap berikutnya</small></button>
            <button class="decision-metric" type="button" data-metric-status="Diterima"><span>Diterima<i class="is-green"></i></span><strong id="accepted-count">00</strong><small>Status diterima</small></button>
          </section>
           <section class="submission-monitoring" id="submission-monitoring" aria-label="Monitoring layanan pengajuan">
             <div class="submission-monitoring-heading"><div><p class="decision-kicker decision-accent">Monitoring layanan</p><h2>Aktivitas pengajuan</h2></div><small id="submission-monitoring-updated">Memuat…</small></div>
             <div class="submission-monitoring-grid">
               <div><strong id="submission-attempt-count">—</strong><span>Percobaan</span></div>
               <div><strong id="submission-success-count">—</strong><span>Berhasil</span></div>
               <div class="is-warning"><strong id="submission-failure-count">—</strong><span>Gagal</span></div>
               <div><strong id="submission-failure-rate">—</strong><span>Rasio gagal</span></div>
             </div>
             <p class="submission-monitoring-note" id="submission-monitoring-note">Belum ada data monitoring.</p>
           </section>

          <section class="decision-workspace">
            <div class="evidence-ledger">
              <div class="ledger-heading">
                <div><p class="decision-kicker decision-accent">Berkas pendaftar</p><h2>Berkas pendukung</h2></div>
                <div class="ledger-actions"><span class="ledger-count" id="list-count">—</span><button class="ledger-filter-button" id="filter-toggle" type="button" aria-expanded="false">☷ Filter</button><button class="ledger-refresh-button" id="refresh-button" type="button" aria-label="Segarkan data">↻</button></div>
              </div>
              <form class="ledger-filters" id="committee-filter-form" hidden>
                <label class="ledger-search"><span aria-hidden="true">⌕</span><input id="search-input" type="search" placeholder="Cari nama, nomor, sekolah, atau wali" autocomplete="off" /></label>
                <label><span class="sr-only">Filter jenjang</span><select id="level-filter"><option value="Semua">Semua jenjang</option>${allowedLevels.map((level) => `<option value="${escapeHtml(level)}">${escapeHtml(level)}</option>`).join("")}</select></label>
                <label><span class="sr-only">Filter status</span><select id="status-filter"><option value="Semua">Semua status</option>${statuses.map((status) => `<option value="${escapeHtml(status)}">${escapeHtml(status)}</option>`).join("")}</select></label>
                <button class="ledger-clear-button" id="clear-filters" type="button">Bersihkan</button>
               </form>
               <div class="bulk-status-toolbar" id="bulk-status-toolbar" hidden>
                 <label class="bulk-select-all"><input id="select-all-applications" type="checkbox" /><span>Pilih semua hasil</span></label>
                 <span class="bulk-selected-count" id="selected-application-count">0 dipilih</span>
                 <label class="bulk-status-field"><span>Ubah status menjadi</span><select id="bulk-status-select"><option value="">Pilih status…</option>${bulkStatusChoices.map((status) => `<option value="${escapeHtml(status)}">${escapeHtml(status)}</option>`).join("")}</select></label>
                 <button class="bulk-status-button" id="bulk-status-button" type="button" disabled>Ubah status terpilih</button>
               </div>
               <div class="ledger-subheading"><span>◫ Antrean verifikasi</span><small>PRIORITAS · TERBARU</small></div>
              <div class="decision-list" id="application-list" aria-live="polite" aria-busy="false"></div>
              <div class="ledger-footer"><span>↑↓ Pilih berkas untuk membuka inspector</span><button id="sync-button" type="button">Sinkronkan data</button></div>
            </div>

            <aside class="decision-inspector" id="detail-panel" aria-live="polite">
              <div class="inspector-empty"><span>01</span><h2>Pilih satu pengajuan</h2><p>Detail, bukti pendukung, dan tindakan keputusan akan muncul di sini setelah Anda memilih dari antrean.</p></div>
            </aside>
          </section>

          <section class="admin-view" id="applications-view" hidden>
            <div class="admin-view-heading"><div><p class="decision-kicker decision-accent">Data pendaftar</p><h2>Semua pengajuan</h2><p>Kelola dan buka detail pendaftar sesuai jenjang kewenangan akun.</p></div><button class="admin-export-button" id="applications-export-button" type="button">Download Excel</button></div>
            <div class="admin-table-wrap" id="applications-table"></div>
          </section>

          <section class="admin-view" id="observations-view" hidden>
            <div class="admin-view-heading"><div><p class="decision-kicker decision-accent">Data observasi</p><h2>Observasi per jenjang</h2><p>Ringkasan pendaftar untuk membantu sekolah melihat tren dan kebutuhan tindak lanjut.</p></div><button class="admin-export-button" id="observations-export-button" type="button">Ekspor hasil</button></div>
            <div class="admin-filter-row"><label>Jenjang<select id="observation-level-filter"><option value="Semua">Semua jenjang</option>${allowedLevels.map((level) => `<option value="${escapeHtml(level)}">${escapeHtml(level)}</option>`).join("")}</select></label><label>Status<select id="observation-status-filter"><option value="Semua">Semua status</option>${statuses.map((status) => `<option value="${escapeHtml(status)}">${escapeHtml(status)}</option>`).join("")}</select></label><button id="observation-refresh" type="button">Muat ulang</button></div>
            <div id="observation-content" class="observation-content"><div class="admin-loading">Memuat observasi…</div></div>
          </section>

           <section class="admin-view" id="master-view" hidden>
              <div class="admin-view-heading"><div><p class="decision-kicker decision-accent">Master data</p><h2>Master pendaftar</h2><p>Nomor pengajuan menjadi identitas utama; NIK anak dan NISN tetap ditampilkan sebagai data terpisah.</p></div><div class="admin-heading-actions"><button class="admin-export-button" id="master-export-button" type="button">Download Excel</button><button class="admin-zip-button" id="bulk-zip-button" type="button">Download ZIP terpilih</button></div></div>
               ${user.username.toLowerCase() === "admin" ? `<section class="quota-adjustment-panel" aria-labelledby="quota-adjustment-title"><div class="share-recap-heading"><div><p class="decision-kicker decision-accent">Penyesuaian kuota</p><h3 id="quota-adjustment-title">Kuota sudah terisi</h3><p>Tambahkan pembayaran yang sudah masuk tetapi belum menjadi formulir. Nilai ini ikut menghitung sisa kuota dan pembatasan pendaftaran.</p></div><span class="share-recap-note">ADMIN ONLY</span></div><div id="quota-adjustment-content"><div class="admin-loading">Memuat pengaturan kuota…</div></div></section><section class="share-recap-panel" aria-labelledby="share-recap-title"><div class="share-recap-heading"><div><p class="decision-kicker decision-accent">Bagikan rekap</p><h3 id="share-recap-title">Rekap pendaftar ke WhatsApp</h3><p>Pilih jenjang untuk membuka WhatsApp dengan daftar nama yang sudah diurutkan dari waktu pendaftaran paling awal.</p></div><span class="share-recap-note">ADMIN ONLY</span></div><div class="share-recap-list" id="share-recap-list"><div class="admin-loading">Menyiapkan rekap…</div></div></section>` : ""}
             <div class="admin-filter-row"><label>Cari<input id="master-search-input" type="search" placeholder="Nama, nomor pengajuan, atau sekolah" /></label><label>Jenjang<select id="master-level-filter"><option value="Semua">Semua jenjang</option>${allowedLevels.map((level) => `<option value="${escapeHtml(level)}">${escapeHtml(level)}</option>`).join("")}</select></label><label>Status<select id="master-status-filter"><option value="Semua">Semua status</option>${statuses.map((status) => `<option value="${escapeHtml(status)}">${escapeHtml(status)}</option>`).join("")}</select></label><label>Urutkan<select id="master-sort-filter"><option value="newest">Terbaru</option><option value="oldest">Terlama</option><option value="name">Nama A–Z</option><option value="status">Status</option></select></label></div>
            <div class="admin-table-wrap" id="master-table"></div>
          </section>

           ${user.username.toLowerCase() === "admin" ? `<section class="admin-view" id="waiting-list-view" hidden>
             <div class="admin-view-heading"><div><p class="decision-kicker decision-accent">Antrean manual</p><h2>Waiting list siswa</h2><p>Nama yang belum mengisi formulir tetap menahan satu kursi. Saat ada pengajuan baru, AI hanya memberi saran kecocokan — admin tetap menentukan apakah itu siswa yang sama.</p></div><span class="share-recap-note">ADMIN ONLY</span></div>
             <div class="waiting-list-layout">
               <section class="waiting-list-form-card">
                 <div class="share-recap-heading"><div><p class="decision-kicker decision-accent">Tambah nama</p><h3>Simpan calon siswa</h3><p>Gunakan nama yang diterima dari daftar manual atau WhatsApp.</p></div></div>
                 <form id="waiting-list-form" class="waiting-list-form">
                   <label>Nama siswa<input id="waiting-list-name" name="nama" type="text" maxlength="120" placeholder="Contoh: Faisal" required /></label>
                   <label>Jenjang<select id="waiting-list-level" name="jenjang" required>${allowedLevels.map((level) => `<option value="${escapeHtml(level)}">${escapeHtml(level)}</option>`).join("")}</select></label>
                   <label>Jenis kelamin<select id="waiting-list-gender" name="jenisKelamin"><option value="">Belum diketahui</option><option value="Laki-laki">Laki-laki</option><option value="Perempuan">Perempuan</option></select></label>
                   <label>Catatan <span class="waiting-list-optional">opsional</span><textarea id="waiting-list-note" name="catatan" maxlength="500" rows="3" placeholder="Contoh: sudah bayar, menunggu link formulir"></textarea></label>
                   <p id="waiting-list-form-feedback" class="waiting-list-feedback" aria-live="polite"></p>
                   <button class="admin-export-button" type="submit" id="waiting-list-save">Tambahkan ke waiting list</button>
                 </form>
               </section>
               <section class="waiting-list-content-card">
                 <div class="share-recap-heading"><div><p class="decision-kicker decision-accent">Kuota yang ditahan</p><h3>Nama yang belum mendaftar</h3><p id="waiting-list-ai-note">Memuat daftar tunggu…</p></div><button class="ledger-refresh-button" id="waiting-list-refresh" type="button" aria-label="Segarkan waiting list">↻</button></div>
                 <div id="waiting-list-content"><div class="admin-loading">Memuat waiting list…</div></div>
               </section>
             </div>
           </section>` : ""}

          <section class="admin-view" id="notifications-view" hidden>
            <div class="admin-view-heading"><div><p class="decision-kicker decision-accent">Pusat notifikasi</p><h2>Hal yang perlu ditindaklanjuti</h2><p>Notifikasi disaring berdasarkan jenjang kewenangan akun Anda.</p></div><button class="admin-export-button" id="mark-all-read-button" type="button">Tandai semua sudah dibaca</button></div>
            <div id="notifications-content" class="notifications-content"><div class="admin-loading">Memuat notifikasi…</div></div>
          </section>

          <footer class="decision-footer"><span>SPMB 2027/2028 · Panel panitia</span><span>◈ Data internal terlindungi</span></footer>
        </div>
      </main>
      <div class="decision-toast" id="decision-toast" role="status" aria-live="polite" hidden></div>
    </div>
  `;
  applyCommitteeTheme(user);

  const listElement = document.getElementById("application-list") as HTMLDivElement;
  const detailElement = document.getElementById("detail-panel") as HTMLElement;
  const filterForm = document.getElementById("committee-filter-form") as HTMLFormElement;
  const filterToggle = document.getElementById("filter-toggle") as HTMLButtonElement;
  const searchInput = document.getElementById("search-input") as HTMLInputElement;
  const levelFilter = document.getElementById("level-filter") as HTMLSelectElement;
  const statusFilter = document.getElementById("status-filter") as HTMLSelectElement;

  function showNotice(message: string) {
    const toast = document.getElementById("decision-toast");
    if (!toast) return;
    toast.textContent = `✓  ${message}`;
    toast.hidden = false;
    if (noticeTimer) window.clearTimeout(noticeTimer);
    noticeTimer = window.setTimeout(() => { toast.hidden = true; }, 3600);
  }

  async function downloadBinary(url: string, options?: RequestInit, filename = "") {
    const response = await fetch(url, options);
    if (!response.ok) {
      const payload = await response.json().catch(() => ({})) as { error?: string };
      throw new Error(payload.error || "File belum dapat diunduh.");
    }
    const blob = await response.blob();
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }

  function setView(view: string) {
    const isDashboard = view === "dashboard";
    document.querySelector<HTMLElement>(".decision-briefing")?.toggleAttribute("hidden", !isDashboard);
    document.querySelector<HTMLElement>(".decision-metrics")?.toggleAttribute("hidden", !isDashboard);
    document.querySelector<HTMLElement>(".decision-workspace")?.toggleAttribute("hidden", !isDashboard);
    ["applications", "observations", "master", "waiting-list", "notifications"].forEach((name) => {
      document.getElementById(`${name}-view`)?.toggleAttribute("hidden", view !== name);
    });
    document.querySelectorAll<HTMLButtonElement>("[data-view]").forEach((button) => {
      button.classList.toggle("is-active", button.dataset.view === view);
    });
    if (view === "applications") void loadApplicationsTable();
    if (view === "observations") void loadObservation();
    if (view === "master") {
      void loadMasterData();
      if (user.username.toLowerCase() === "admin") {
        void loadShareRecap();
        void loadQuotaAdjustmentEditor();
      }
    }
    if (view === "waiting-list" && user.username.toLowerCase() === "admin") void loadWaitingList();
    if (view === "notifications") void loadNotifications();
    closeRail();
  }

  function filterQuery(source: "current" | "master" | "observation"): string {
    const params = new URLSearchParams();
    const values = source === "master"
      ? {
          q: (document.getElementById("master-search-input") as HTMLInputElement).value.trim(),
          jenjang: (document.getElementById("master-level-filter") as HTMLSelectElement).value,
          status: (document.getElementById("master-status-filter") as HTMLSelectElement).value,
        }
      : source === "observation"
        ? {
            jenjang: (document.getElementById("observation-level-filter") as HTMLSelectElement).value,
            status: (document.getElementById("observation-status-filter") as HTMLSelectElement).value,
          }
        : { q: searchInput.value.trim(), jenjang: levelFilter.value, status: statusFilter.value };
    if (values.q) params.set("q", values.q);
    if (values.jenjang && values.jenjang !== "Semua") params.set("jenjang", values.jenjang);
    if (values.status && values.status !== "Semua") params.set("status", values.status);
    return params.toString();
  }

  function renderApplicationTable(items: ApplicationListItem[], target: HTMLElement, selectable = false) {
    if (!items.length) {
      target.innerHTML = `<div class="admin-empty"><strong>Belum ada pendaftar</strong><span>Data yang sesuai filter akan muncul di sini.</span></div>`;
      return;
    }
     target.innerHTML = `<table class="admin-table"><thead><tr>${selectable ? "<th><span class=\"sr-only\">Pilih</span></th>" : ""}<th>Nomor pengajuan</th><th>Nama calon peserta didik</th><th>Jenjang</th><th>Asal sekolah</th><th>Status</th><th>Tanggal pengajuan</th><th><span class="sr-only">Aksi</span></th></tr></thead><tbody>${items.map((item) => `
      <tr>
        ${selectable ? `<td><input class="master-row-check" type="checkbox" value="${item.id}" aria-label="Pilih ${escapeHtml(item.nama_calon)}" /></td>` : ""}
        <td><strong>${escapeHtml(applicationNumber(item.id))}</strong></td>
        <td><strong>${escapeHtml(item.nama_calon)}</strong><small>${escapeHtml(item.email)}</small></td>
        <td><span class="admin-level-tag">${escapeHtml(item.jenjang)}</span></td>
        <td>${escapeHtml(item.nama_sekolah_asal || "—")}</td>
        <td><span class="status-badge status-${escapeHtml(statusClass(item.status))}">${escapeHtml(item.status)}</span></td>
        <td>${escapeHtml(formatDate(item.created_at))}</td>
        <td><button class="admin-open-button" type="button" data-admin-application-id="${item.id}">Buka</button></td>
      </tr>`).join("")}</tbody></table>`;
    target.querySelectorAll<HTMLButtonElement>("[data-admin-application-id]").forEach((button) => {
      button.addEventListener("click", () => {
        setView("dashboard");
        void loadDetail(Number(button.dataset.adminApplicationId), true);
      });
    });
  }

  async function loadApplicationsTable() {
    const target = document.getElementById("applications-table");
    if (!target) return;
    target.innerHTML = `<div class="admin-loading">Memuat data pendaftar…</div>`;
    try {
      const result = await requestJSON<{ items: ApplicationListItem[]; total: number }>(`/api/applications?${filterQuery("current")}`);
      renderApplicationTable(result.items, target);
    } catch (error) {
      target.innerHTML = `<div class="admin-empty is-error">${escapeHtml(error instanceof Error ? error.message : "Data belum dapat dimuat.")}</div>`;
    }
  }

  function renderObservation(data: ObservationResponse) {
    const content = document.getElementById("observation-content");
    if (!content) return;
    const breakdown = (title: string, values: Record<string, number>) => `<section class="observation-card"><h3>${title}</h3><div class="observation-bars">${Object.entries(values).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([label, count]) => `<div class="observation-bar"><span>${escapeHtml(label)}</span><b>${count}</b><i><em style="width:${data.total ? Math.round((count / data.total) * 100) : 0}%"></em></i></div>`).join("") || `<p class="admin-muted">Belum ada data.</p>`}</div></section>`;
    content.innerHTML = `
      <div class="observation-summary">
        <div><span>Total pendaftar</span><strong>${data.total}</strong><small>${escapeHtml(data.jenjang)}</small></div>
        <div><span>Lolos verifikasi berkas</span><strong>${data.counts["Lolos Verifikasi Berkas"] || 0}</strong><small>Siap masuk tahap berikutnya</small></div>
        <div><span>Diterima</span><strong>${data.counts.Diterima || 0}</strong><small>Keputusan akhir</small></div>
        <div><span>Berkas belum lengkap</span><strong>${data.incompleteDocuments}</strong><small>Perlu ditindaklanjuti</small></div>
      </div>
      <div class="observation-card observation-trend"><h3>Tren pengajuan</h3><div class="trend-list">${data.trends.slice(-14).map((item) => `<div><span>${escapeHtml(item.date)}</span><b>${item.count}</b><i><em style="width:${data.total ? Math.max(4, Math.round((item.count / data.total) * 100)) : 0}%"></em></i></div>`).join("") || `<p class="admin-muted">Belum ada pengajuan pada periode ini.</p>`}</div></div>
      <div class="observation-grid">${breakdown("Jenis kelamin", data.breakdowns.jenisKelamin)}${breakdown("Kelompok usia · 31 Juli 2027", data.breakdowns.kelompokUsia)}${breakdown("Status pengajuan", data.breakdowns.status)}${breakdown("Asal sekolah", data.breakdowns.asalSekolah)}</div>
      <div class="observation-card"><h3>Kelengkapan dokumen</h3><div class="completion-summary"><strong>${data.breakdowns.kelengkapan.lengkap}</strong><span>lengkap</span><strong>${data.breakdowns.kelengkapan.belumLengkap}</strong><span>belum lengkap</span></div></div>`;
  }

  async function loadObservation() {
    const content = document.getElementById("observation-content");
    if (!content) return;
    content.innerHTML = `<div class="admin-loading">Memuat observasi…</div>`;
    try {
      const result = await requestJSON<ObservationResponse>(`/api/admin/observations?${filterQuery("observation")}`);
      renderObservation(result);
    } catch (error) {
      content.innerHTML = `<div class="admin-empty is-error">${escapeHtml(error instanceof Error ? error.message : "Observasi belum dapat dimuat.")}</div>`;
    }
  }

  async function loadMasterData() {
    const target = document.getElementById("master-table");
    if (!target) return;
    target.innerHTML = `<div class="admin-loading">Memuat master data…</div>`;
    try {
      const result = await requestJSON<{ items: MasterApplication[]; total: number }>(`/api/admin/master-data?${filterQuery("master")}`);
      const sort = (document.getElementById("master-sort-filter") as HTMLSelectElement).value;
      const items = [...result.items].sort((a, b) => {
        if (sort === "oldest") return new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
        if (sort === "name") return a.nama_calon.localeCompare(b.nama_calon, "id");
        if (sort === "status") return a.status.localeCompare(b.status, "id") || a.nama_calon.localeCompare(b.nama_calon, "id");
        return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
      });
      renderApplicationTable(items, target, true);
    } catch (error) {
      target.innerHTML = `<div class="admin-empty is-error">${escapeHtml(error instanceof Error ? error.message : "Master data belum dapat dimuat.")}</div>`;
    }
  }

  function whatsappRecapUrl(
    jenjang: string,
    items: MasterApplication[],
    quota: RegistrationQuota | undefined,
    waitingItems: WaitingListItem[],
  ): string {
    const orderedItems = [...items].sort((a, b) => {
      const dateDifference = new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
      return dateDifference || a.id - b.id;
    });
    const buildSection = (
      sectionTitle: string,
      sectionItems: MasterApplication[],
      sectionQuota: number | null,
      sectionRemaining: number | null,
      sectionWaitingItems: WaitingListItem[] = [],
    ) => {
      const slots = sectionQuota === null
        ? Math.max(sectionItems.length, 1)
        : sectionQuota;
      const waitingSlots = Math.min(
        sectionWaitingItems.length,
        Math.max(0, slots - sectionItems.length),
      );
      const lines = Array.from({ length: slots }, (_, index) => {
        const item = sectionItems[index];
        const waitingItem = sectionWaitingItems[index - sectionItems.length];
        return item
          ? `${index + 1}. ${item.nama_calon} . ${applicationNumber(item.id)}`
            : index < sectionItems.length + waitingSlots && waitingItem
            ? `${index + 1}. ${waitingItem.nama}`
          : `${index + 1}.`;
      });
      return [
        sectionTitle,
        `Kuota tersedia : ${sectionRemaining === null ? "Tidak dibatasi" : sectionRemaining}`,
        "",
        "Urutan pendaftaran _(terlama ke terbaru)_ :",
        "*NAMA . NOMOR PENDAFTARAN*",
        ...lines,
      ].join("\n");
    };

    const messageSections = quota?.gender
      ? quota.gender.map((gender) => {
          const genderValue = gender.jenisKelamin;
          const genderItems = orderedItems.filter((item) => item.jenis_kelamin === genderValue);
          const genderWaitingItems = waitingItems.filter((item) => item.jenis_kelamin === genderValue);
          return buildSection(
            genderValue === "Laki-laki" ? "PUTRA" : "PUTRI",
            genderItems,
            gender.quota,
            gender.remaining,
            genderWaitingItems,
          );
        })
      : [buildSection(
          "",
          orderedItems,
          quota?.quota ?? null,
          quota?.remaining ?? null,
           waitingItems,
        )];

    const message = [
      "*REKAP PENDAFTAR SPMB TISA 2027/2028*",
      `Jenjang : ${jenjang}`,
      "",
      ...messageSections,
    ].join("\n");
    return `https://wa.me/?text=${encodeURIComponent(message)}`;
  }

  function renderShareRecap(items: MasterApplication[], summary: RegistrationQuotaSummary, waitingItems: WaitingListItem[]) {
    const target = document.getElementById("share-recap-list");
    if (!target) return;
    const grouped = new Map<string, MasterApplication[]>();
    items.forEach((item) => {
      const current = grouped.get(item.jenjang) || [];
      current.push(item);
      grouped.set(item.jenjang, current);
    });
    const levels = allowedLevels;
    if (!levels.length) {
      target.innerHTML = `<div class="admin-empty"><strong>Belum ada pendaftar untuk dibagikan</strong><span>Rekap per jenjang akan muncul setelah data pendaftaran tersedia.</span></div>`;
      return;
    }
    target.innerHTML = levels.map((level) => {
      const levelItems = grouped.get(level) || [];
      const quota = summary.levels.find((item) => item.jenjang === level);
      const orderedItems = [...levelItems].sort((a, b) => {
        const dateDifference = new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
        return dateDifference || a.id - b.id;
      });
      const preview = orderedItems.slice(0, 3).map((item) => escapeHtml(item.nama_calon)).join(" · ");
      const remaining = orderedItems.length - Math.min(orderedItems.length, 3);
      const quotaText = quota?.quota === null
        ? "Kuota tidak dibatasi"
        : quota
          ? `Terisi ${quota.filled}/${quota.quota} · Sisa ${quota.remaining}`
          : "Kuota belum tersedia";
      const genderText = quota?.gender
        ? ` · ${quota.gender.map((gender) => `${gender.jenisKelamin === "Laki-laki" ? "Putra" : "Putri"} ${gender.filled}/${gender.quota}`).join(" · ")}`
        : "";
      return `<article class="share-recap-item"><div class="share-recap-item-copy"><span class="admin-level-tag">${escapeHtml(level)}</span><strong>${orderedItems.length} pendaftar</strong><small>${escapeHtml(quotaText)}${escapeHtml(genderText)}</small><small>${preview || "Belum ada pendaftar"}${remaining > 0 ? ` +${remaining} lainnya` : ""}</small></div><button class="share-whatsapp-button" type="button" data-share-jenjang="${escapeHtml(level)}">Bagikan ke WhatsApp</button></article>`;
    }).join("");
    target.querySelectorAll<HTMLButtonElement>("[data-share-jenjang]").forEach((button) => {
      button.addEventListener("click", () => {
        const jenjang = button.dataset.shareJenjang;
        if (!jenjang) return;
        const levelItems = grouped.get(jenjang) || [];
        const quota = summary.levels.find((item) => item.jenjang === jenjang);
        const levelWaitingItems = waitingItems.filter((item) => item.jenjang === jenjang);
        window.open(whatsappRecapUrl(jenjang, levelItems, quota, levelWaitingItems), "_blank", "noopener,noreferrer");
        showNotice(`Rekap ${jenjang} siap dibagikan di WhatsApp.`);
      });
    });
  }

  async function loadShareRecap() {
    const target = document.getElementById("share-recap-list");
    if (!target) return;
    target.innerHTML = `<div class="admin-loading">Menyiapkan rekap…</div>`;
    try {
      const [result, quotaSummary, waitingResult] = await Promise.all([
        requestJSON<{ items: MasterApplication[]; total: number }>("/api/admin/master-data"),
        requestJSON<RegistrationQuotaSummary>("/api/quotas"),
        requestJSON<{ items: WaitingListItem[] }>("/api/admin/waiting-list"),
      ]);
      renderShareRecap(result.items, quotaSummary, waitingResult.items);
    } catch (error) {
      target.innerHTML = `<div class="admin-empty is-error">${escapeHtml(error instanceof Error ? error.message : "Rekap belum dapat dimuat.")}</div>`;
    }
  }

  function renderQuotaAdjustmentEditor(
    adjustments: RegistrationQuotaAdjustment[],
    summary: RegistrationQuotaSummary,
  ) {
    const target = document.getElementById("quota-adjustment-content");
    if (!target) return;
    const adjustmentValue = (jenjang: string, jenisKelamin: string | null) =>
      adjustments.find((item) => item.jenjang === jenjang && item.jenisKelamin === jenisKelamin)?.filled || 0;
    const levelCards = summary.levels.map((level) => {
      const genderRows = level.gender?.map((gender) => {
        const value = adjustmentValue(level.jenjang, gender.jenisKelamin);
        return `<label class="quota-adjustment-field"><span>${gender.jenisKelamin === "Laki-laki" ? "Putra" : "Putri"}</span><input type="number" min="0" max="100000" step="1" inputmode="numeric" value="${value}" data-quota-jenjang="${escapeHtml(level.jenjang)}" data-quota-gender="${escapeHtml(gender.jenisKelamin)}" /><small>Formulir ${gender.registeredFilled} + waiting ${gender.waitingFilled} + tambahan ${value} = ${gender.filled}/${gender.quota}</small></label>`;
      }).join("");
      const value = level.gender ? null : adjustmentValue(level.jenjang, null);
       return `<article class="quota-adjustment-card"><div class="quota-adjustment-card-head"><div><span class="admin-level-tag">${escapeHtml(level.jenjang)}</span><strong>${level.quota === null ? "Tidak dibatasi" : `Kuota ${level.quota}`}</strong></div><small>Terisi efektif ${level.filled}</small></div>${genderRows || `<label class="quota-adjustment-field"><span>Tambahan terisi</span><input type="number" min="0" max="100000" step="1" inputmode="numeric" value="${value || 0}" data-quota-jenjang="${escapeHtml(level.jenjang)}" data-quota-gender="" /><small>Formulir ${level.registeredFilled} + waiting ${level.waitingFilled} + tambahan ${value || 0} = ${level.filled}${level.quota === null ? "" : `/${level.quota}`}</small></label>`}</article>`;
    }).join("");
    target.innerHTML = `<form class="quota-adjustment-form" id="quota-adjustment-form"><div class="quota-adjustment-grid">${levelCards}</div><div class="quota-adjustment-actions"><p id="quota-adjustment-feedback" class="quota-adjustment-feedback">Perubahan hanya berlaku untuk hitungan kuota, bukan jumlah formulir.</p><button class="admin-export-button" type="submit" id="quota-adjustment-save">Simpan penyesuaian kuota</button></div></form>`;
    document.getElementById("quota-adjustment-form")?.addEventListener("submit", async (event) => {
      event.preventDefault();
      const button = document.getElementById("quota-adjustment-save") as HTMLButtonElement | null;
      const feedback = document.getElementById("quota-adjustment-feedback");
      const inputs = [...target.querySelectorAll<HTMLInputElement>("[data-quota-jenjang]")];
      const payload = inputs.map((input) => ({
        jenjang: input.dataset.quotaJenjang || "",
        jenisKelamin: input.dataset.quotaGender || null,
        filled: Number(input.value),
      }));
      if (payload.some((item) => !Number.isSafeInteger(item.filled) || item.filled < 0)) {
        if (feedback) feedback.textContent = "Gunakan bilangan bulat 0 atau lebih.";
        return;
      }
      if (button) {
        button.disabled = true;
        button.textContent = "Menyimpan…";
      }
      try {
        const result = await requestJSON<{ summary: RegistrationQuotaSummary }>("/api/admin/quota-adjustments", {
          method: "PUT",
          body: JSON.stringify({ adjustments: payload }),
        });
        renderQuotaAdjustmentEditor(payload, result.summary);
        await loadShareRecap();
        showNotice("Penyesuaian kuota berhasil disimpan.");
      } catch (error) {
        if (feedback) feedback.textContent = error instanceof Error ? error.message : "Penyesuaian kuota belum dapat disimpan.";
      } finally {
        if (button) {
          button.disabled = false;
          button.textContent = "Simpan penyesuaian kuota";
        }
      }
    });
  }

  async function loadQuotaAdjustmentEditor() {
    const target = document.getElementById("quota-adjustment-content");
    if (!target) return;
    target.innerHTML = `<div class="admin-loading">Memuat pengaturan kuota…</div>`;
    try {
      const [adjustments, summary] = await Promise.all([
        requestJSON<{ items: RegistrationQuotaAdjustment[] }>("/api/admin/quota-adjustments"),
        requestJSON<RegistrationQuotaSummary>("/api/quotas"),
      ]);
      renderQuotaAdjustmentEditor(adjustments.items, summary);
    } catch (error) {
      target.innerHTML = `<div class="admin-empty is-error">${escapeHtml(error instanceof Error ? error.message : "Pengaturan kuota belum dapat dimuat.")}</div>`;
    }
  }

  function renderWaitingList(items: WaitingListItem[], aiEnabled: boolean) {
    const target = document.getElementById("waiting-list-content");
    const note = document.getElementById("waiting-list-ai-note");
    if (!target || !note) return;
    note.textContent = aiEnabled
      ? "Pencocokan nama dibantu AI. Semua hasil wajib dikonfirmasi admin."
      : "AI belum aktif; sistem memakai pemeriksaan kemiripan nama sebagai cadangan.";
    if (!items.length) {
      target.innerHTML = `<div class="admin-empty"><strong>Waiting list masih kosong</strong><span>Tambahkan nama siswa untuk menahan kursi sebelum mereka mengisi formulir.</span></div>`;
      return;
    }
    target.innerHTML = `<div class="waiting-list-summary"><strong>${items.length}</strong><span>nama aktif · kursi yang sedang ditahan</span></div>${items.map((item) => {
      const matches = item.matches.slice(0, 3);
       return `<article class="waiting-list-item">
         <div class="waiting-list-item-head"><div><span class="admin-level-tag">${escapeHtml(item.jenjang)}</span><h4>${escapeHtml(item.nama)}</h4><small>Ditambahkan ${escapeHtml(formatDate(item.created_at))} · ${escapeHtml(item.jenis_kelamin || "Jenis kelamin belum diketahui")}</small></div><div class="waiting-list-item-tools"><span class="waiting-list-reserve">1 kursi ditahan</span><button class="waiting-list-delete" type="button" data-waiting-delete-id="${item.id}" data-waiting-delete-name="${escapeHtml(item.nama)}">Hapus</button></div></div>
        ${item.catatan ? `<p class="waiting-list-note">${escapeHtml(item.catatan)}</p>` : ""}
        <div class="waiting-list-match-area">
          <div class="waiting-list-match-heading"><span>${matches.length ? "Saran kecocokan pengajuan" : "Belum ada saran kecocokan"}</span>${matches.length ? "<small>Periksa nama sebelum menghapus antrean</small>" : "<small>Waiting list tetap aktif</small>"}</div>
          ${matches.map((match) => `<div class="waiting-list-match">
            <div class="waiting-list-match-copy"><strong>${escapeHtml(match.applicationName)}</strong><span>${Math.round(match.confidence * 100)}% mirip · ${escapeHtml(match.source === "ai" ? "AI" : "pemeriksaan nama")}</span><small>${escapeHtml(match.reason)}</small></div>
            <div class="waiting-list-match-actions"><button class="waiting-list-confirm" type="button" data-waiting-decision="confirmed" data-waiting-id="${item.id}" data-application-id="${match.applicationId}">Ya, siswa yang sama</button><button class="waiting-list-reject" type="button" data-waiting-decision="rejected" data-waiting-id="${item.id}" data-application-id="${match.applicationId}">Bukan orang yang sama</button></div>
          </div>`).join("")}
        </div>
      </article>`;
    }).join("")}`;
    target.querySelectorAll<HTMLButtonElement>("[data-waiting-decision]").forEach((button) => {
      button.addEventListener("click", async () => {
        const waitingListId = Number(button.dataset.waitingId);
        const applicationId = Number(button.dataset.applicationId);
        const decision = button.dataset.waitingDecision;
        if (!waitingListId || !applicationId || !decision) return;
        if (decision === "confirmed" && !window.confirm(`Konfirmasi bahwa pendaftar ${button.closest(".waiting-list-match")?.querySelector("strong")?.textContent || ""} adalah ${button.closest(".waiting-list-item")?.querySelector("h4")?.textContent || ""}? Nama ini akan dihapus dari waiting list.`)) return;
        button.disabled = true;
        try {
          await requestJSON(`/api/admin/waiting-list/${waitingListId}/match-decision`, {
            method: "POST",
            body: JSON.stringify({ applicationId, decision }),
          });
          await loadWaitingList();
          await loadShareRecap();
          showNotice(decision === "confirmed" ? "Kecocokan dikonfirmasi; nama dihapus dari waiting list." : "Saran kecocokan ditolak dan tidak akan ditampilkan lagi.");
        } catch (error) {
          button.disabled = false;
          showNotice(error instanceof Error ? error.message : "Keputusan kecocokan belum dapat disimpan.");
        }
      });
    });
    target.querySelectorAll<HTMLButtonElement>("[data-waiting-delete-id]").forEach((button) => {
      button.addEventListener("click", async () => {
        const waitingListId = Number(button.dataset.waitingDeleteId);
        const waitingName = button.dataset.waitingDeleteName || "nama ini";
        if (!waitingListId) return;
        if (!window.confirm(`Hapus ${waitingName} dari waiting list? Kursi yang ditahan akan langsung dibebaskan dan riwayat kecocokannya ikut dihapus.`)) return;
        button.disabled = true;
        try {
          await requestJSON(`/api/admin/waiting-list/${waitingListId}`, { method: "DELETE" });
          await loadWaitingList();
          await loadShareRecap();
          showNotice(`${waitingName} berhasil dihapus dari waiting list.`);
        } catch (error) {
          button.disabled = false;
          showNotice(error instanceof Error ? error.message : "Nama waiting list belum dapat dihapus.");
        }
      });
    });
  }

  async function loadWaitingList() {
    const target = document.getElementById("waiting-list-content");
    if (!target) return;
    target.innerHTML = `<div class="admin-loading">Mencari kecocokan nama…</div>`;
    try {
      const result = await requestJSON<{ items: WaitingListItem[]; aiEnabled: boolean }>("/api/admin/waiting-list");
      renderWaitingList(result.items, result.aiEnabled);
    } catch (error) {
      target.innerHTML = `<div class="admin-empty is-error">${escapeHtml(error instanceof Error ? error.message : "Waiting list belum dapat dimuat.")}</div>`;
    }
  }

  document.getElementById("waiting-list-form")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget as HTMLFormElement;
    const button = document.getElementById("waiting-list-save") as HTMLButtonElement | null;
    const feedback = document.getElementById("waiting-list-form-feedback");
    const nama = (document.getElementById("waiting-list-name") as HTMLInputElement).value.trim();
    const jenjang = (document.getElementById("waiting-list-level") as HTMLSelectElement).value;
    const jenisKelamin = (document.getElementById("waiting-list-gender") as HTMLSelectElement).value || null;
    const catatan = (document.getElementById("waiting-list-note") as HTMLTextAreaElement).value.trim();
    if (!nama) return;
    if (button) {
      button.disabled = true;
      button.textContent = "Menyimpan…";
    }
    if (feedback) feedback.textContent = "";
    try {
      await requestJSON("/api/admin/waiting-list", {
        method: "POST",
        body: JSON.stringify({ nama, jenjang, jenisKelamin, catatan }),
      });
      form.reset();
      if (feedback) {
        feedback.textContent = "Nama berhasil ditambahkan dan satu kursi ditahan.";
        feedback.className = "waiting-list-feedback is-success";
      }
      await loadWaitingList();
      await loadShareRecap();
    } catch (error) {
      if (feedback) {
        feedback.textContent = error instanceof Error ? error.message : "Nama belum dapat ditambahkan.";
        feedback.className = "waiting-list-feedback is-error";
      }
    } finally {
      if (button) {
        button.disabled = false;
        button.textContent = "Tambahkan ke waiting list";
      }
    }
  });
  document.getElementById("waiting-list-refresh")?.addEventListener("click", () => void loadWaitingList());

  function renderNotifications(items: AdminNotification[]) {
    const target = document.getElementById("notifications-content");
    if (!target) return;
    if (!items.length) {
      target.innerHTML = `<div class="admin-empty"><strong>Semua sudah tertangani</strong><span>Belum ada notifikasi untuk jenjang yang menjadi tanggung jawab akun ini.</span></div>`;
      return;
    }
    target.innerHTML = items.map((item) => `
      <article class="notification-item${item.read ? "" : " is-unread"}">
        <span class="notification-dot" aria-hidden="true"></span>
        <div><p>${escapeHtml(item.title)}</p><strong>${escapeHtml(item.nama_calon || "Pendaftar")} · ${escapeHtml(applicationNumber(item.application_id || 0))}</strong><small>${escapeHtml(item.jenjang)} · ${escapeHtml(formatDate(item.created_at))}</small><span>${escapeHtml(item.message)}</span></div>
        <button type="button" data-notification-id="${item.id}">${item.read ? "Baca" : "Tandai dibaca"}</button>
      </article>`).join("");
    target.querySelectorAll<HTMLButtonElement>("[data-notification-id]").forEach((button) => {
      button.addEventListener("click", async () => {
        const notificationId = Number(button.dataset.notificationId);
        await requestJSON(`/api/admin/notifications/${notificationId}/read`, { method: "POST" });
        await loadNotifications();
      });
    });
  }

  async function loadNotifications() {
    try {
      const result = await requestJSON<{ items: AdminNotification[]; unreadCount: number }>("/api/admin/notifications");
      const headerCount = document.getElementById("header-unread-count");
      const navCount = document.getElementById("nav-unread-count");
      [headerCount, navCount].forEach((element) => {
        if (!element) return;
        element.textContent = String(result.unreadCount);
        element.toggleAttribute("hidden", result.unreadCount === 0);
      });
      renderNotifications(result.items);
    } catch (error) {
      const target = document.getElementById("notifications-content");
      if (target) target.innerHTML = `<div class="admin-empty is-error">${escapeHtml(error instanceof Error ? error.message : "Notifikasi belum dapat dimuat.")}</div>`;
    }
  }

  function formatMetric(value: number) {
    return String(value).padStart(2, "0");
  }

  function renderStats(items: ApplicationListItem[], total: number) {
    const newCount = items.filter((item) => item.status === "Baru").length;
    const readyCount = items.filter((item) => item.status === "Lolos Verifikasi Berkas").length;
    const acceptedCount = items.filter((item) => item.status === "Diterima").length;
    const totalCount = document.getElementById("total-count");
    const newElement = document.getElementById("new-count");
    const readyElement = document.getElementById("ready-count");
    const acceptedElement = document.getElementById("accepted-count");
    if (totalCount) totalCount.textContent = formatMetric(total);
    if (newElement) newElement.textContent = formatMetric(newCount);
    if (readyElement) readyElement.textContent = formatMetric(readyCount);
    if (acceptedElement) acceptedElement.textContent = formatMetric(acceptedCount);
    const completion = total ? Math.round((acceptedCount / total) * 100) : 0;
    const completionValue = document.getElementById("completion-value");
    if (completionValue) completionValue.textContent = `${completion}%`;
  }

  async function loadSubmissionMonitoring() {
    const updated = document.getElementById("submission-monitoring-updated");
    const note = document.getElementById("submission-monitoring-note");
    try {
      const result = await requestJSON<SubmissionMonitoringResponse>("/api/admin/submission-monitoring");
      const attempts = document.getElementById("submission-attempt-count");
      const successes = document.getElementById("submission-success-count");
      const failures = document.getElementById("submission-failure-count");
      const failureRate = document.getElementById("submission-failure-rate");
      if (attempts) attempts.textContent = String(result.attempts);
      if (successes) successes.textContent = String(result.successes);
      if (failures) failures.textContent = String(result.failures);
      if (failureRate) failureRate.textContent = `${(result.failureRate * 100).toFixed(1)}%`;
      if (updated) updated.textContent = `Sejak ${formatDate(result.startedAt)}`;
      const [topReason, topCount] = Object.entries(result.failuresByReason)[0] ?? [];
      if (note) {
        note.textContent = topReason
          ? `Kegagalan terbanyak: ${topReason.replaceAll("_", " ")} (${topCount}).${result.lastFailureAt ? ` Terakhir ${formatDate(result.lastFailureAt)}.` : ""}`
          : "Belum ada kegagalan pengajuan pada sesi server ini.";
      }
    } catch (error) {
      if (updated) updated.textContent = "Tidak tersedia";
      if (note) note.textContent = error instanceof Error ? error.message : "Monitoring belum dapat dimuat.";
    }
  }

  function setListMessage(message: string, variant = "") {
    listElement.innerHTML = `<div class="ledger-message ${variant}"><span aria-hidden="true">${variant === "is-error" ? "!" : "—"}</span><p>${escapeHtml(message)}</p></div>`;
  }

  function syncBulkStatusToolbar(): void {
    const toolbar = document.getElementById("bulk-status-toolbar") as HTMLDivElement;
    const selectAll = document.getElementById("select-all-applications") as HTMLInputElement;
    const selectedCount = document.getElementById("selected-application-count") as HTMLSpanElement;
    const statusSelect = document.getElementById("bulk-status-select") as HTMLSelectElement;
    const actionButton = document.getElementById("bulk-status-button") as HTMLButtonElement;
    const visibleIds = new Set(visibleApplicationIds);
    const selectedVisibleCount = [...selectedApplicationIds].filter((id) => visibleIds.has(id)).length;
    toolbar.hidden = visibleApplicationIds.length === 0;
    selectedCount.textContent = `${selectedVisibleCount} dipilih`;
    selectAll.checked = visibleApplicationIds.length > 0 && selectedVisibleCount === visibleApplicationIds.length;
    selectAll.indeterminate = selectedVisibleCount > 0 && selectedVisibleCount < visibleApplicationIds.length;
    actionButton.disabled = selectedVisibleCount === 0 || !statusSelect.value;
  }

  function renderList(items: ApplicationListItem[], total: number) {
    renderStats(items, total);
    visibleApplicationIds = items.map((item) => item.id);
    selectedApplicationIds.clear();
    const countElement = document.getElementById("list-count");
    if (countElement) countElement.textContent = `${total} pengajuan`;
    if (!items.length) {
      setListMessage("Belum ada pengajuan yang sesuai dengan pencarian.", "is-empty");
      syncBulkStatusToolbar();
      return;
    }
    listElement.innerHTML = items.map((item) => {
      const initials = item.nama_calon.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
      const selected = selectedId === item.id;
      const statusLabel = item.status === "Baru" ? "Menunggu review" : item.status;
      const registrationLabel = item.status_pendaftaran === "Pindahan"
        ? ` · Pindahan · kelas ${escapeHtml(item.kelas_tujuan || "—")}`
        : "";
      return `
        <div class="decision-application-row${selected ? " is-selected" : ""}" role="button" tabindex="0" data-application-id="${item.id}" aria-label="Buka berkas ${escapeHtml(item.nama_calon)}" aria-current="${selected ? "true" : "false"}">
          <input class="application-select" type="checkbox" data-select-application-id="${item.id}" aria-label="Pilih ${escapeHtml(item.nama_calon)}" />
          <span class="decision-avatar">${escapeHtml(initials)}</span>
          <span class="decision-row-main"><strong>${escapeHtml(item.nama_calon)}</strong><small>${escapeHtml(applicationNumber(item.id))} · ${escapeHtml(item.jenjang)}${registrationLabel}</small><span class="decision-row-meta"><b>${escapeHtml(item.jenjang)}</b><span>${escapeHtml(statusLabel)}</span></span></span>
          <span class="decision-row-date">${escapeHtml(formatDate(item.created_at))}</span><span class="decision-row-arrow" aria-hidden="true">›</span>
        </div>
      `;
    }).join("");
    listElement.querySelectorAll<HTMLElement>("[data-application-id]").forEach((row) => {
      const openDetail = (event: Event) => {
        if ((event.target as HTMLElement).closest("[data-select-application-id]")) return;
        void loadDetail(Number(row.dataset.applicationId), true);
      };
      row.addEventListener("click", openDetail);
      row.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          openDetail(event);
        }
      });
    });
    listElement.querySelectorAll<HTMLInputElement>("[data-select-application-id]").forEach((checkbox) => {
      checkbox.addEventListener("change", () => {
        const id = Number(checkbox.dataset.selectApplicationId);
        if (checkbox.checked) selectedApplicationIds.add(id);
        else selectedApplicationIds.delete(id);
        syncBulkStatusToolbar();
      });
    });
    syncBulkStatusToolbar();
  }

  async function loadList() {
    listElement.setAttribute("aria-busy", "true");
    listElement.innerHTML = `<div class="ledger-skeletons">${[1, 2, 3, 4].map(() => `<div class="ledger-skeleton"><i></i><span><b></b><small></small><em></em></span></div>`).join("")}</div>`;
    const params = new URLSearchParams();
    if (searchInput.value.trim()) params.set("q", searchInput.value.trim());
    if (levelFilter.value !== "Semua") params.set("jenjang", levelFilter.value);
    if (statusFilter.value !== "Semua") params.set("status", statusFilter.value);
    try {
      const result = await requestJSON<{ items: ApplicationListItem[]; total: number }>(`/api/applications?${params.toString()}`);
      renderList(result.items, result.total);
    } catch (error) {
      setListMessage(error instanceof Error ? error.message : "Daftar belum dapat dimuat.", "is-error");
    } finally {
      listElement.setAttribute("aria-busy", "false");
    }
  }

  function renderDetail(application: ApplicationDetail) {
    selectedApplication = application;
    const availableDocuments = application.files.filter((file) => file.available).length;
    const totalDocuments = application.files.length;
    const completion = totalDocuments ? Math.round((availableDocuments / totalDocuments) * 100) : 0;
    const documents = application.files.map((file) => file.available
      ? `<a class="inspector-document" href="${escapeHtml(file.url)}" target="_blank" rel="noreferrer"><span class="document-check">✓</span><span><strong>${escapeHtml(file.label)}</strong><small>Verifikasi berkas · buka preview ↗</small></span><b>›</b></a>`
      : `<div class="inspector-document is-missing"><span class="document-check">!</span><span><strong>${escapeHtml(file.label)}</strong><small>Belum tersedia · perlu cek</small></span></div>`).join("");
    detailElement.className = "decision-inspector is-open";
    detailElement.innerHTML = `
      <div class="inspector-scroll">
        <div class="inspector-header">
          <div><p class="decision-kicker">▣ Decision inspector</p><h2>${escapeHtml(application.nama_calon)}</h2><span>${escapeHtml(applicationNumber(application.id))} · dikirim ${escapeHtml(formatDate(application.created_at))}</span></div>
           <div class="inspector-header-actions">${user.username.toLowerCase() === "admin" ? '<button class="inspector-delete-button" id="delete-application-button" type="button">Hapus pendaftar</button>' : ""}<button class="inspector-receipt-button" id="single-receipt-button" type="button">Unduh bukti PDF</button><button class="inspector-zip-button" id="single-zip-button" type="button">ZIP berkas</button><button class="inspector-close" id="inspector-close" type="button" aria-label="Tutup inspector">×</button></div>
        </div>
        <div class="inspector-tags"><span>${escapeHtml(application.jenjang)}</span><span>${escapeHtml(application.status)}</span><span class="is-priority">${application.status === "Baru" ? "● Prioritas review" : "● Dalam proses"}</span></div>
        <div class="inspector-note"><p>CATATAN REVIEWER</p><strong>${application.status === "Baru" ? "Pengajuan baru menunggu pembacaan pertama." : "Pastikan setiap bukti pendukung sudah sesuai sebelum keputusan akhir."}</strong></div>
           <dl class="inspector-facts">${field("Nomor pengajuan", applicationNumber(application.id))}${field("Sekolah asal", application.nama_sekolah_asal)}${field("Alamat domisili", application.alamat_domisili)}${field("Nomor WhatsApp orang tua", application.nomor_hp_orangtua)}${field("Email", application.email)}</dl>
        <section class="inspector-section"><div class="inspector-section-title"><h3>Bukti pendukung</h3><b>${availableDocuments}/${totalDocuments || 0} lengkap</b></div><div class="inspector-progress"><i style="width: ${completion}%"></i></div><div class="inspector-documents">${documents || `<p class="inspector-muted">Belum ada daftar dokumen.</p>`}</div></section>
     <section class="inspector-section inspector-actions"><p class="decision-kicker">TINDAKAN KEPUTUSAN</p><div class="decision-action-grid"><button type="button" data-decision="Perlu Perbaikan Data" class="decision-action is-return">↺<span>Minta perbaikan data</span></button><button type="button" data-decision="Lolos Verifikasi Berkas" class="decision-action is-hold">✓<span>Lolos verifikasi berkas</span></button><button type="button" data-decision="Observasi" class="decision-action is-return">◷<span>Masuk observasi</span></button><button type="button" data-decision="Lolos Observasi" class="decision-action is-hold">✓<span>Lolos observasi</span></button><button type="button" data-decision="Diterima" class="decision-action is-approve">★<span>Diterima</span></button></div><p class="decision-feedback" id="status-feedback" aria-live="polite"></p><label class="manual-status-label" for="application-status">Status manual</label><select id="application-status">${statuses.map((status) => `<option value="${escapeHtml(status)}" ${status === application.status ? "selected" : ""}>${escapeHtml(status)}</option>`).join("")}</select><button type="button" class="manual-status-save" id="save-manual-status" hidden>Simpan status</button><label class="manual-status-label correction-note-label" for="correction-note">Catatan perbaikan <small>wajib untuk “Perlu Perbaikan Data”</small></label><textarea id="correction-note" maxlength="2000" rows="4" placeholder="Tuliskan data atau berkas yang perlu diperbaiki…">${escapeHtml(String(application.catatan_perbaikan || ""))}</textarea></section>
         <section class="inspector-section detail-section"><h3>Calon peserta didik</h3><dl class="detail-grid">${field("Nama lengkap", application.nama_calon)}${field("Nama panggilan", application.nama_panggilan)}${field("Jenis kelamin", application.jenis_kelamin)}${field("Jenis pendaftaran", application.status_pendaftaran)}${field("Kelas tujuan", application.kelas_tujuan ? `Kelas ${application.kelas_tujuan}` : null)}${field("Tempat, tanggal lahir", `${application.tempat_lahir || "—"}, ${application.tanggal_lahir || "—"}`)}${field("NISN", application.nisn)}${field("NIK anak", application.nik_anak)}${field("Alamat domisili", application.alamat_domisili, "span-2")}${field("Anak ke-", application.anak_ke)}${field("Jumlah saudara", application.jumlah_saudara)}${field("Status anak", application.status_anak)}${field("Agama", application.agama)}${field("Kewarganegaraan", application.warga_negara)}${field("Tinggi / berat", `${application.tinggi_badan || "—"} cm / ${application.berat_badan || "—"} kg`)}${field("Transportasi", application.transportasi)}${field("Jarak ke sekolah", application.jarak_sekolah)}${field("Riwayat penyakit", application.riwayat_penyakit, "span-2")}</dl></section>
        <section class="inspector-section detail-section"><h3>Sekolah asal</h3><dl class="detail-grid">${field("Nama sekolah", application.nama_sekolah_asal, "span-2")}${field("Tahun lulus", application.tahun_lulus)}${field("Alamat sekolah", application.alamat_sekolah_asal, "span-2")}</dl></section>
        <section class="inspector-section detail-section"><h3>Orang tua & wali</h3><dl class="detail-grid">${field("Nomor Kartu Keluarga", application.nomor_kk)}${field("NIK ayah", application.nik_ayah)}${field("Nama ayah", application.nama_ayah)}${field("Pekerjaan ayah", application.pekerjaan_ayah)}${field("Penghasilan ayah", application.penghasilan_ayah)}${field("NIK ibu", application.nik_ibu)}${field("Nama ibu", application.nama_ibu)}${field("Pekerjaan ibu", application.pekerjaan_ibu)}${field("Penghasilan ibu", application.penghasilan_ibu)}${field("Nama wali", application.nama_wali)}${field("Hubungan wali", application.hubungan_wali)}</dl></section>
      </div>
    `;
    document.getElementById("inspector-close")?.addEventListener("click", () => detailElement.classList.remove("is-open"));
      document.getElementById("single-receipt-button")?.addEventListener("click", () => {
        void downloadBinary(`/api/admin/applications/${application.id}/receipt`, undefined, `${applicationNumber(application.id)}_bukti-formulir.pdf`)
          .then(() => showNotice("Bukti pendaftaran berhasil diunduh."))
          .catch((error) => showNotice(error instanceof Error ? error.message : "Bukti pendaftaran belum dapat dibuat."));
      });
     document.getElementById("single-zip-button")?.addEventListener("click", () => {
       void downloadBinary(`/api/admin/applications/${application.id}/files.zip`, undefined, `${applicationNumber(application.id)}-berkas.zip`)
         .then(() => showNotice("ZIP berkas berhasil diunduh."))
         .catch((error) => showNotice(error instanceof Error ? error.message : "ZIP belum dapat dibuat."));
     });
     document.getElementById("delete-application-button")?.addEventListener("click", async (event) => {
       const button = event.currentTarget as HTMLButtonElement;
       const confirmed = window.confirm(`Hapus data ${application.nama_calon} (${applicationNumber(application.id)}) secara permanen? Data dan berkas pendukungnya akan dihapus.`);
       if (!confirmed) return;
       button.disabled = true;
       button.textContent = "Menghapus…";
       try {
         await requestJSON<{ success: boolean }>(`/api/applications/${application.id}`, { method: "DELETE" });
         selectedId = null;
         selectedApplication = null;
         detailElement.className = "decision-inspector";
         detailElement.innerHTML = '<div class="inspector-empty"><span>01</span><h2>Pilih satu pengajuan</h2><p>Detail, bukti pendukung, dan tindakan keputusan akan muncul di sini setelah Anda memilih dari antrean.</p></div>';
         await loadList();
         showNotice("Data pendaftar dan berkas pendukung berhasil dihapus.");
       } catch (error) {
         button.disabled = false;
         button.textContent = "Hapus pendaftar";
         showNotice(error instanceof Error ? error.message : "Data pendaftar belum dapat dihapus.");
       }
     });
     detailElement.querySelectorAll<HTMLButtonElement>("[data-decision]").forEach((button) => {
       button.addEventListener("click", () => {
         const nextStatus = button.dataset.decision || "";
         if (nextStatus === "Perlu Perbaikan Data") {
           const statusSelect = document.getElementById("application-status") as HTMLSelectElement | null;
           const correctionNote = document.getElementById("correction-note") as HTMLTextAreaElement | null;
           const saveButton = document.getElementById("save-manual-status") as HTMLButtonElement | null;
           const feedback = document.getElementById("status-feedback");
           if (statusSelect) statusSelect.value = nextStatus;
           if (correctionNote) correctionNote.required = true;
           if (saveButton) saveButton.hidden = false;
           if (feedback) {
             feedback.textContent = "Isi catatan perbaikan, lalu klik Simpan status.";
             feedback.className = "decision-feedback";
           }
           correctionNote?.focus();
           return;
         }
         void updateStatus(nextStatus, "Tindakan keputusan tersimpan.");
       });
     });
     const manualStatusSelect = document.getElementById("application-status") as HTMLSelectElement | null;
     const correctionNote = document.getElementById("correction-note") as HTMLTextAreaElement | null;
     const saveManualStatusButton = document.getElementById("save-manual-status") as HTMLButtonElement | null;
     const syncCorrectionNoteState = () => {
       const needsNote = manualStatusSelect?.value === "Perlu Perbaikan Data";
       if (correctionNote) correctionNote.required = Boolean(needsNote);
       if (saveManualStatusButton) saveManualStatusButton.hidden = !needsNote;
     };
     syncCorrectionNoteState();
     manualStatusSelect?.addEventListener("change", () => {
       syncCorrectionNoteState();
       if (manualStatusSelect.value === "Perlu Perbaikan Data") {
         const feedback = document.getElementById("status-feedback");
         if (feedback) {
           feedback.textContent = "Isi catatan perbaikan, lalu simpan status.";
           feedback.className = "decision-feedback";
         }
         correctionNote?.focus();
         return;
       }
       void updateStatus(manualStatusSelect.value, "Status pengajuan diperbarui.");
     });
     saveManualStatusButton?.addEventListener("click", () => {
       void updateStatus(manualStatusSelect?.value || "", "Status dan catatan perbaikan tersimpan.");
     });
  }

  async function loadDetail(id: number, shouldScroll: boolean) {
    selectedId = id;
    detailElement.className = "decision-inspector is-open";
    detailElement.innerHTML = `<div class="inspector-loading"><i></i><i></i><i></i><p>Memuat decision inspector…</p></div>`;
    try {
      const result = await requestJSON<ApplicationDetail>(`/api/applications/${id}`);
      renderDetail(result);
      renderCurrentListSelection();
      if (shouldScroll && window.matchMedia("(max-width: 980px)").matches) detailElement.scrollIntoView({ behavior: "smooth", block: "start" });
    } catch (error) {
      detailElement.innerHTML = `<div class="inspector-empty is-error"><span>!</span><h2>Detail belum tersedia</h2><p>${escapeHtml(error instanceof Error ? error.message : "Detail belum dapat dimuat.")}</p></div>`;
    }
  }

  function renderCurrentListSelection() {
    listElement.querySelectorAll<HTMLElement>("[data-application-id]").forEach((row) => {
      const isSelected = Number(row.dataset.applicationId) === selectedId;
      row.classList.toggle("is-selected", isSelected);
      row.setAttribute("aria-current", isSelected ? "true" : "false");
    });
  }

  async function updateStatus(nextStatus: string, successMessage: string) {
    if (!selectedApplication || !selectedId || !statuses.includes(nextStatus)) return;
    const feedback = document.getElementById("status-feedback");
     const controls = detailElement.querySelectorAll<HTMLButtonElement | HTMLSelectElement>("[data-decision], #application-status, #save-manual-status");
     const correctionNote = (document.getElementById("correction-note") as HTMLTextAreaElement | null)?.value.trim() || "";
    controls.forEach((control) => { control.disabled = true; });
    if (feedback) feedback.textContent = "Menyimpan keputusan…";
    try {
      const result = await requestJSON<{ status: string }>(`/api/applications/${selectedId}/status`, { method: "PATCH", body: JSON.stringify({ status: nextStatus, catatan_perbaikan: correctionNote }) });
      selectedApplication.status = result.status;
       selectedApplication.catatan_perbaikan = nextStatus === "Perlu Perbaikan Data" ? correctionNote : null;
      renderDetail(selectedApplication);
      await loadList();
      showNotice(successMessage);
    } catch (error) {
      if (feedback) {
        feedback.textContent = error instanceof Error ? error.message : "Belum tersimpan.";
        feedback.className = "decision-feedback is-error";
      }
     } finally {
       controls.forEach((control) => { control.disabled = false; });
    }
  }

  let searchTimer: number | undefined;
  function scheduleListLoad() {
    if (searchTimer) window.clearTimeout(searchTimer);
    searchTimer = window.setTimeout(() => { void loadList(); }, 240);
  }

  filterToggle.addEventListener("click", () => {
    const shouldOpen = filterForm.hidden;
    filterForm.hidden = !shouldOpen;
    filterToggle.setAttribute("aria-expanded", String(shouldOpen));
    filterToggle.classList.toggle("is-active", shouldOpen);
    if (shouldOpen) searchInput.focus();
  });
  filterForm.addEventListener("submit", (event) => { event.preventDefault(); void loadList(); });
  searchInput.addEventListener("input", scheduleListLoad);
  levelFilter.addEventListener("change", () => void loadList());
  statusFilter.addEventListener("change", () => void loadList());
  document.getElementById("select-all-applications")?.addEventListener("change", (event) => {
    const checked = (event.currentTarget as HTMLInputElement).checked;
    visibleApplicationIds.forEach((id) => {
      if (checked) selectedApplicationIds.add(id);
      else selectedApplicationIds.delete(id);
    });
    listElement.querySelectorAll<HTMLInputElement>("[data-select-application-id]").forEach((checkbox) => {
      checkbox.checked = checked;
    });
    syncBulkStatusToolbar();
  });
  document.getElementById("bulk-status-select")?.addEventListener("change", syncBulkStatusToolbar);
  document.getElementById("bulk-status-button")?.addEventListener("click", async () => {
    const ids = [...selectedApplicationIds].filter((id) => visibleApplicationIds.includes(id));
    const status = (document.getElementById("bulk-status-select") as HTMLSelectElement).value;
    if (!ids.length || !statusChoices.includes(status)) return;
    const button = document.getElementById("bulk-status-button") as HTMLButtonElement;
    button.disabled = true;
    button.textContent = "Menyimpan…";
    try {
      const result = await requestJSON<{ message: string }>("/api/applications/status", {
        method: "PATCH",
        body: JSON.stringify({ ids, status }),
      });
      selectedApplicationIds.clear();
      (document.getElementById("bulk-status-select") as HTMLSelectElement).value = "";
      showNotice(result.message);
      await loadList();
    } catch (error) {
      showNotice(error instanceof Error ? error.message : "Status terpilih belum dapat diperbarui.");
    } finally {
      button.textContent = "Ubah status terpilih";
      syncBulkStatusToolbar();
    }
  });
  document.getElementById("clear-filters")?.addEventListener("click", () => {
    searchInput.value = "";
    levelFilter.value = "Semua";
    statusFilter.value = "Semua";
    void loadList();
  });
  document.getElementById("refresh-button")?.addEventListener("click", () => { void loadList(); showNotice("Berkas terbaru sedang dimuat."); });
  document.getElementById("sync-button")?.addEventListener("click", () => { void loadList(); showNotice("Sinkronisasi data dimulai."); });
  document.querySelectorAll<HTMLButtonElement>("[data-metric-status]").forEach((button) => {
    button.addEventListener("click", () => {
      const metricStatus = button.dataset.metricStatus || "Semua";
      statusFilter.value = metricStatus;
      filterForm.hidden = false;
      filterToggle.setAttribute("aria-expanded", "true");
      filterToggle.classList.add("is-active");
      void loadList();
    });
  });
  document.querySelectorAll<HTMLButtonElement>("[data-nav-message]").forEach((button) => {
    button.addEventListener("click", () => showNotice(button.dataset.navMessage || ""));
  });
  const rail = document.getElementById("decision-rail");
  const closeRail = () => { rail?.classList.remove("is-mobile-open"); document.getElementById("rail-scrim")?.classList.remove("is-visible"); };
  document.getElementById("rail-menu-button")?.addEventListener("click", () => { rail?.classList.add("is-mobile-open"); document.getElementById("rail-scrim")?.classList.add("is-visible"); });
  document.getElementById("rail-close-button")?.addEventListener("click", closeRail);
  document.getElementById("rail-scrim")?.addEventListener("click", closeRail);
  document.querySelectorAll<HTMLButtonElement>("[data-view]").forEach((button) => {
    button.addEventListener("click", () => setView(button.dataset.view || "dashboard"));
  });
  document.getElementById("notification-button")?.addEventListener("click", () => setView("notifications"));
  document.getElementById("quick-master-button")?.addEventListener("click", () => setView("master"));
  document.getElementById("observation-refresh")?.addEventListener("click", () => void loadObservation());
  document.getElementById("observation-level-filter")?.addEventListener("change", () => void loadObservation());
  document.getElementById("observation-status-filter")?.addEventListener("change", () => void loadObservation());
  document.getElementById("master-level-filter")?.addEventListener("change", () => void loadMasterData());
  document.getElementById("master-status-filter")?.addEventListener("change", () => void loadMasterData());
  document.getElementById("master-sort-filter")?.addEventListener("change", () => void loadMasterData());
  document.getElementById("master-search-input")?.addEventListener("input", () => {
    if (searchTimer) window.clearTimeout(searchTimer);
    searchTimer = window.setTimeout(() => { void loadMasterData(); }, 240);
  });
  const exportMaster = (source: "current" | "master" | "observation") => {
    void downloadBinary(`/api/admin/export.xlsx?${filterQuery(source)}`, undefined, "master-data-spmb-2027.xlsx")
      .then(() => showNotice("Excel berhasil diunduh."))
      .catch((error) => showNotice(error instanceof Error ? error.message : "Excel belum dapat diunduh."));
  };
  document.getElementById("applications-export-button")?.addEventListener("click", () => exportMaster("current"));
  document.getElementById("master-export-button")?.addEventListener("click", () => exportMaster("master"));
  document.getElementById("observations-export-button")?.addEventListener("click", () => exportMaster("observation"));
  document.getElementById("bulk-zip-button")?.addEventListener("click", () => {
    const ids = Array.from(document.querySelectorAll<HTMLInputElement>(".master-row-check:checked")).map((checkbox) => Number(checkbox.value));
    if (!ids.length) {
      showNotice("Pilih minimal satu pendaftar terlebih dahulu.");
      return;
    }
    void downloadBinary("/api/admin/files.zip", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids }),
    }, "spmb-2027-berkas.zip")
      .then(() => showNotice("ZIP berkas berhasil diunduh."))
      .catch((error) => showNotice(error instanceof Error ? error.message : "ZIP belum dapat dibuat."));
  });
  document.getElementById("mark-all-read-button")?.addEventListener("click", async () => {
    await requestJSON("/api/admin/notifications/read-all", { method: "POST" });
    await loadNotifications();
    showNotice("Semua notifikasi ditandai sudah dibaca.");
  });
  document.getElementById("logout-button")?.addEventListener("click", async () => {
    await requestJSON("/api/auth/logout", { method: "POST" }).catch(() => undefined);
    renderLogin();
  });

  void loadList();
  void loadNotifications();
  void loadSubmissionMonitoring();
  window.setInterval(() => { void loadNotifications(); }, 45_000);
  window.setInterval(() => { void loadSubmissionMonitoring(); }, 45_000);
}

async function bootstrap() {
  try {
    const result = await requestJSON<{ user: AuthUser }>("/api/auth/me");
    renderDashboard(result.user);
  } catch {
    renderLogin();
  }
}

void bootstrap();

export {};