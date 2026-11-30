"use server";
import { runAndRedirect, str } from "@/lib/flash";
import { addCert, addManual, importGithub, importResume } from "@/lib/services/sources";
import { requireUser } from "@/lib/session";

const P = "/dashboard/sources";

export async function importGithubAction(fd: FormData) {
  await runAndRedirect(P, async () => {
    const { supabase, profile } = await requireUser();
    const r = await importGithub(supabase, profile, str(fd, "username"));
    return `Imported ${r.facts} facts from GitHub. Review them below.`;
  });
}

export async function uploadResumeAction(fd: FormData) {
  await runAndRedirect(P, async () => {
    const { supabase, profile } = await requireUser();
    const file = fd.get("file");
    if (!(file instanceof File) || file.size === 0) throw new Error("Choose a PDF file.");
    const r = await importResume(supabase, profile, file);
    return `Extracted ${r.facts} facts from your resume. Confirm the ones that are right.`;
  });
}

export async function addCertAction(fd: FormData) {
  await runAndRedirect(P, async () => {
    const { supabase, profile } = await requireUser();
    const title = str(fd, "title");
    if (!title) throw new Error("Certificate name is required.");
    await addCert(supabase, profile, {
      title,
      issuer: str(fd, "issuer"),
      issued: str(fd, "issued"),
      credentialId: str(fd, "credential_id"),
      url: str(fd, "url"),
      confirmed: fd.get("confirmed") === "on",
    });
    return "Certificate added.";
  });
}

export async function addBragAction(fd: FormData) {
  await runAndRedirect(P, async () => {
    const { supabase, profile } = await requireUser();
    const lines = str(fd, "lines").split("\n");
    const url = str(fd, "url");
    const r = await addManual(supabase, profile, str(fd, "title"), lines, url || undefined);
    return `Added ${r.facts} facts.`;
  });
}

export async function confirmFact(fd: FormData) {
  await runAndRedirect(P, async () => {
    const { supabase } = await requireUser();
    const { error } = await supabase.from("source_facts").update({ user_confirmed: fd.get("value") === "1" }).eq("id", str(fd, "id"));
    if (error) throw new Error(error.message);
    return "Updated.";
  });
}

export async function deleteFact(fd: FormData) {
  await runAndRedirect(P, async () => {
    const { supabase } = await requireUser();
    const { error } = await supabase.from("source_facts").delete().eq("id", str(fd, "id"));
    if (error) throw new Error(error.message);
    return "Fact deleted.";
  });
}

export async function deleteSource(fd: FormData) {
  await runAndRedirect(P, async () => {
    const { supabase } = await requireUser();
    const id = str(fd, "id");
    const { data: src } = await supabase.from("sources").select("storage_path").eq("id", id).single();
    if (src?.storage_path) await supabase.storage.from("sources").remove([src.storage_path]);
    const { error } = await supabase.from("sources").delete().eq("id", id);
    if (error) throw new Error(error.message);
    return "Source and its facts deleted.";
  });
}
