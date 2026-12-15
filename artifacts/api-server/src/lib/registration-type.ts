const transferLevels = ["SD", "SMP"] as const;

export function isTransferRegistration(status: string | null | undefined, jenjang: string): boolean {
  return status === "Pindahan" && transferLevels.includes(jenjang as (typeof transferLevels)[number]);
}

export function isValidTransferClass(jenjang: string, kelas: string): boolean {
  if (!/^[1-9]$/.test(kelas)) return false;
  const grade = Number(kelas);
  return jenjang === "SD" ? grade <= 6 : jenjang === "SMP" ? grade >= 7 : false;
}
