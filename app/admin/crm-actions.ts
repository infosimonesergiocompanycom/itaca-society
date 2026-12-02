"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/server/auth";
import { addNote, addTag, audienceLabel, deleteNote, removeTag } from "@/lib/server/crm";
import {
  createCampaign,
  deleteCampaign,
  duplicateCampaign,
  getCampaign,
  processQueue,
  retryFailed,
  sendTest,
  startCampaign,
  updateCampaign,
} from "@/lib/server/campaigns";
import { automationDefs, saveAutomation, sendAutomationTest, type AutomationKey } from "@/lib/server/automations";

const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
const contactPath = (email: string) => `/admin/contatti/${encodeURIComponent(email)}`;

/* ---------------------------------- Contatti ---------------------------------- */

export async function addTagAction(fd: FormData) {
  await requireAdmin();
  const email = str(fd, "email");
  for (const t of str(fd, "tag").split(",")) await addTag(email, t);
  revalidatePath(contactPath(email));
}

export async function removeTagAction(fd: FormData) {
  await requireAdmin();
  const email = str(fd, "email");
  await removeTag(email, str(fd, "tag"));
  revalidatePath(contactPath(email));
}

export async function addNoteAction(fd: FormData) {
  const admin = await requireAdmin();
  const email = str(fd, "email");
  await addNote(email, str(fd, "body"), `${admin.first_name} ${admin.last_name}`);
  revalidatePath(contactPath(email));
}

export async function deleteNoteAction(fd: FormData) {
  await requireAdmin();
  await deleteNote(str(fd, "id"));
  revalidatePath(contactPath(str(fd, "email")));
}

/* -------------------------------- Newsletter --------------------------------- */

export async function newCampaignAction() {
  const admin = await requireAdmin();
  const id = await createCampaign(admin.id);
  redirect(`/admin/newsletter/${id}`);
}

function campaignFields(fd: FormData) {
  const audience = str(fd, "audience");
  return {
    subject: str(fd, "subject").slice(0, 200),
    preheader: str(fd, "preheader").slice(0, 200),
    body: String(fd.get("body") ?? "").slice(0, 20000),
    image: str(fd, "image") || null,
    cta_label: str(fd, "cta_label") || null,
    cta_url: str(fd, "cta_url") || null,
    audience: audience in audienceLabel ? audience : "consenso",
    interest: str(fd, "interest") || null,
    tag: str(fd, "tag") || null,
  };
}

export async function saveCampaignAction(fd: FormData) {
  await requireAdmin();
  const id = str(fd, "id");
  await updateCampaign(id, campaignFields(fd));
  revalidatePath(`/admin/newsletter/${id}`);
  redirect(`/admin/newsletter/${id}?salvata=1`);
}

export async function testCampaignAction(fd: FormData) {
  const admin = await requireAdmin();
  const id = str(fd, "id");
  await updateCampaign(id, campaignFields(fd));
  const c = await getCampaign(id);
  const ok = c ? await sendTest(c, admin.email) : false;
  redirect(`/admin/newsletter/${id}?prova=${ok ? "ok" : "errore"}`);
}

export async function sendCampaignAction(fd: FormData) {
  await requireAdmin();
  const id = str(fd, "id");
  await updateCampaign(id, campaignFields(fd));
  const n = await startCampaign(id);
  if (n > 0) after(() => processQueue());
  revalidatePath("/admin/newsletter");
  redirect(`/admin/newsletter/${id}?${n > 0 ? "inviata=1" : "vuota=1"}`);
}

export async function continueQueueAction(fd: FormData) {
  await requireAdmin();
  const id = str(fd, "id");
  await processQueue();
  redirect(`/admin/newsletter/${id}`);
}

export async function retryCampaignAction(fd: FormData) {
  await requireAdmin();
  const id = str(fd, "id");
  await retryFailed(id);
  after(() => processQueue());
  redirect(`/admin/newsletter/${id}`);
}

export async function duplicateCampaignAction(fd: FormData) {
  const admin = await requireAdmin();
  const nid = await duplicateCampaign(str(fd, "id"), admin.id);
  redirect(nid ? `/admin/newsletter/${nid}` : "/admin/newsletter");
}

export async function deleteCampaignAction(fd: FormData) {
  await requireAdmin();
  await deleteCampaign(str(fd, "id"));
  redirect("/admin/newsletter");
}

/* ------------------------------ Email automatiche ------------------------------ */

const isKey = (k: string): k is AutomationKey => automationDefs.some((d) => d.key === k);

async function persistAutomation(fd: FormData, key: AutomationKey) {
  const def = automationDefs.find((d) => d.key === key)!;
  const subject = str(fd, "subject");
  const body = String(fd.get("body") ?? "").trim();
  await saveAutomation(key, {
    enabled: fd.get("enabled") === "on",
    subject: subject && subject !== def.subject ? subject : null,
    body: body && body !== def.body ? body : null,
  });
}

export async function saveAutomationAction(fd: FormData) {
  await requireAdmin();
  const key = str(fd, "key");
  if (!isKey(key)) return;
  await persistAutomation(fd, key);
  redirect(`/admin/automazioni?salvata=${key}#${key}`);
}

export async function resetAutomationAction(fd: FormData) {
  await requireAdmin();
  const key = str(fd, "key");
  if (!isKey(key)) return;
  await saveAutomation(key, { enabled: fd.get("enabled") === "on", subject: null, body: null });
  redirect(`/admin/automazioni?ripristinata=${key}#${key}`);
}

/** Salva le modifiche in corso e invia una prova all'amministratore, con dati d'esempio. */
export async function testAutomationAction(fd: FormData) {
  const admin = await requireAdmin();
  const key = str(fd, "key");
  if (!isKey(key)) return;
  await persistAutomation(fd, key);
  const ok = await sendAutomationTest(key, admin.email);
  redirect(`/admin/automazioni?prova=${ok ? "ok" : "errore"}&k=${key}#${key}`);
}
