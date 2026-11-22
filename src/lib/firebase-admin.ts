import fs from "fs";
import { initializeApp, getApps } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";

let fallbackProjectId: string | undefined = process.env.FIREBASE_PROJECT_ID;

if (!fallbackProjectId) {
  try {
    const raw = fs.readFileSync(
      new URL("../../firebase-applet-config.json", import.meta.url),
      "utf8"
    );
    const parsed = JSON.parse(raw) as { projectId?: string };
    fallbackProjectId = parsed.projectId;
  } catch {
    // Optional in serverless environments using GOOGLE_CLOUD_PROJECT / env config
  }
}

if (!getApps().length) {
  initializeApp(fallbackProjectId ? { projectId: fallbackProjectId } : undefined);
}

export const adminAuth = getAuth();
