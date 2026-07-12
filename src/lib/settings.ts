import { prisma } from "./prisma";
import { SETTING_DEFAULTS } from "./constants";

export async function getSetting(key: string): Promise<string> {
  const row = await prisma.appSetting.findUnique({ where: { key } });
  return row?.value ?? SETTING_DEFAULTS[key] ?? "";
}

export async function getSettingInt(key: string): Promise<number> {
  const v = parseInt(await getSetting(key), 10);
  return Number.isNaN(v) ? parseInt(SETTING_DEFAULTS[key] ?? "0", 10) : v;
}

export async function getSettingBool(key: string): Promise<boolean> {
  return (await getSetting(key)) === "true";
}

export async function getAllSettings(): Promise<Record<string, string>> {
  const rows = await prisma.appSetting.findMany();
  const out: Record<string, string> = { ...SETTING_DEFAULTS };
  for (const r of rows) out[r.key] = r.value;
  return out;
}

export async function setSetting(key: string, value: string) {
  await prisma.appSetting.upsert({
    where: { key },
    update: { value },
    create: { key, value },
  });
}
