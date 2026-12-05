/**
 * TGSoft Super Admin - Initial Administrative Bootstrap Utility
 *
 * PURPOSE:
 * Assigns the trusted 'superAdmin: true' Firebase Custom Claim to an explicitly
 * specified administrator account using the Firebase Admin SDK.
 *
 * USAGE:
 * npx tsx scripts/bootstrap-super-admin.ts --email=admin@tgsoft.com
 * or
 * npx tsx scripts/bootstrap-super-admin.ts --uid=<FIREBASE_AUTH_UID>
 *
 * SAFETY RULES:
 * 1. Must be run locally by a trusted system administrator with Admin SDK credentials or ADC.
 * 2. Requires exactly one explicitly supplied email or UID (never automatic or public).
 * 3. Never contains hardcoded passwords or embedded credentials.
 * 4. Refuses to assign claims when the user is present in business_owners.
 * 5. Safe to run multiple times (idempotent).
 */

import { getApps, initializeApp, cert, applicationDefault } from "firebase-admin/app";
import { getAuth, type Auth, type UserRecord } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import fs from "node:fs";
import path from "node:path";

const TARGET_PROJECT_ID = "tg-soft-admin-panel";

function loadLocalEnvironment(): void {
  const envPath = path.resolve(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return;

  const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const match = line.match(/^([A-Z][A-Z0-9_]*)=(.*)$/);
    if (!match || process.env[match[1]]) continue;

    let value = match[2].trim();
    if (
      value.length >= 2 &&
      ((value.startsWith("\"") && value.endsWith("\"")) ||
        (value.startsWith("'") && value.endsWith("'")))
    ) {
      value = value.slice(1, -1);
    }
    process.env[match[1]] = value;
  }
}

loadLocalEnvironment();

function parseArgs(): { email?: string; uid?: string; revoke?: boolean } {
  const args = process.argv.slice(2);
  const parsed: { email?: string; uid?: string; revoke?: boolean } = {};

  for (const arg of args) {
    if (arg.startsWith("--email=")) {
      parsed.email = arg.slice("--email=".length).trim();
    } else if (arg.startsWith("--uid=")) {
      parsed.uid = arg.slice("--uid=".length).trim();
    } else if (arg === "--revoke") {
      parsed.revoke = true;
    }
  }

  return parsed;
}

async function initAdminSDK(): Promise<Auth> {
  const projectId = process.env.FIREBASE_ADMIN_PROJECT_ID || TARGET_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_ADMIN_CLIENT_EMAIL;
  let privateKey = process.env.FIREBASE_ADMIN_PRIVATE_KEY;
  const serviceAccountPath = process.env.FIREBASE_ADMIN_SERVICE_ACCOUNT_PATH || process.env.GOOGLE_APPLICATION_CREDENTIALS;

  if (projectId !== TARGET_PROJECT_ID) {
    console.error(`[ERROR] Mismatched project ID '${projectId}'. Must be '${TARGET_PROJECT_ID}'.`);
    process.exit(1);
  }

  const existingApps = getApps();
  if (existingApps.length > 0) {
    const app = existingApps.find((candidate) => candidate.name === "[DEFAULT]") ?? existingApps[0];
    if (app.options.projectId !== projectId) {
      console.error(`[ERROR] Existing Firebase Admin app targets '${app.options.projectId}'. Must be '${projectId}'.`);
      process.exit(1);
    }
    return getAuth(app);
  }

  if (clientEmail && privateKey) {
    privateKey = privateKey.replace(/\\n/g, "\n");
    initializeApp({
      credential: cert({
        projectId,
        clientEmail,
        privateKey,
      }),
      projectId,
    });
  } else {
    if (serviceAccountPath) {
      process.env.GOOGLE_APPLICATION_CREDENTIALS = serviceAccountPath;
    } else {
      console.log("[INFO] No service-account credentials configured; using Application Default Credentials.");
    }

    initializeApp({
      credential: applicationDefault(),
      projectId,
    });
  }

  return getAuth();
}

async function main() {
  const args = parseArgs();

  if (process.argv.includes("--help") || process.argv.includes("-h")) {
    console.log("\nTGSoft Super Admin Bootstrap Utility");
    console.log("Assign or revoke a Super Admin custom claim for an existing account.");
    console.log("\nUsage:");
    console.log("  npm run bootstrap:admin -- --email=admin@tgsoft.com");
    console.log("  npm run bootstrap:admin -- --uid=<FIREBASE_AUTH_UID>");
    console.log("  npm run bootstrap:admin -- --email=admin@tgsoft.com --revoke");
    console.log("\nProvide exactly one target. Authentication can use service-account environment variables,");
    console.log("a configured credentials file, or Application Default Credentials (gcloud ADC).");
    console.log("This tool never creates accounts or assigns passwords.");
    process.exit(0);
  }

  const targetArgumentCount = process.argv
    .slice(2)
    .filter((arg) => arg.startsWith("--email=") || arg.startsWith("--uid="))
    .length;

  if (targetArgumentCount !== 1 || Boolean(args.email) === Boolean(args.uid)) {
    console.log("\n===========================================================");
    console.log("   TGSoft Super Admin - Initial Bootstrap Tool             ");
    console.log("===========================================================");
    console.error("\nError: Specify exactly one administrator target: --email OR --uid.");
    console.log("\nExamples:");
    console.log("  npx tsx scripts/bootstrap-super-admin.ts --email=admin@tgsoft.com");
    console.log("  npx tsx scripts/bootstrap-super-admin.ts --uid=USER_FIREBASE_UID");
    console.log("  npx tsx scripts/bootstrap-super-admin.ts --email=admin@tgsoft.com --revoke");
    console.log("\nOptional flag:");
    console.log("  --revoke    Remove superAdmin claims from the specified user\n");
    process.exit(1);
  }

  const auth = await initAdminSDK();
  const db = getFirestore(auth.app);

  let targetUser: UserRecord;

  try {
    if (args.uid) {
      targetUser = await auth.getUser(args.uid);
    } else if (args.email) {
      targetUser = await auth.getUserByEmail(args.email);
    } else {
      throw new Error("No target identity provided.");
    }
  } catch (err: unknown) {
    const error = err as { code?: string; message?: string };
    console.error(`\n[ERROR] Unable to locate target user in Firebase Authentication: ${error.message}`);
    process.exit(1);
  }

  console.log("\n--- Target Account Located ---");
  console.log(`UID:   ${targetUser.uid}`);
  console.log(`Email: ${targetUser.email}`);
  console.log(`Existing Claims: ${JSON.stringify(targetUser.customClaims || {})}`);

  if (args.revoke) {
    console.log("\nRevoking Super Admin privileges...");
    const updatedClaims = { ...(targetUser.customClaims || {}) };
    delete updatedClaims.superAdmin;
    delete updatedClaims.role;

    await auth.setCustomUserClaims(targetUser.uid, updatedClaims);
    await auth.revokeRefreshTokens(targetUser.uid);

    console.log("[SUCCESS] Super Admin privileges revoked successfully.");
    console.log("Active sessions and refresh tokens have been invalidated.");
    process.exit(0);
  }

  // Safety check: verify user is not an ordinary Business Owner
  try {
    const ownerDoc = await db.collection("business_owners").doc(targetUser.uid).get();
    if (ownerDoc.exists) {
      console.error("\n[BLOCKED] This user UID exists in the 'business_owners' collection.");
      console.error("Existing Business Owner accounts cannot be assigned Super Admin privileges.");
      process.exit(1);
    }
  } catch (err: unknown) {
    const error = err as { message?: string };
    console.error("\n[BLOCKED] Could not verify the existing Owner isolation boundary.");
    console.error(`Fail-closed verification error: ${error.message || "Unknown Firestore error"}`);
    process.exit(1);
  }

  console.log("\nAssigning custom claims: { superAdmin: true, role: 'super_admin' }...");
  const newClaims = {
    ...(targetUser.customClaims || {}),
    superAdmin: true,
    role: "super_admin",
  };

  await auth.setCustomUserClaims(targetUser.uid, newClaims);
  // Revoke previous tokens so fresh claims are required on next login
  await auth.revokeRefreshTokens(targetUser.uid);

  console.log("\n===========================================================");
  console.log("  [SUCCESS] Super Admin Role Assigned Successfully!        ");
  console.log("===========================================================");
  console.log(`UID:         ${targetUser.uid}`);
  console.log(`Email:       ${targetUser.email}`);
  console.log(`Claims:      ${JSON.stringify(newClaims)}`);
  console.log("\nThe administrator can now sign in at the web portal: /login");
  console.log("===========================================================\n");
}

main().catch((err) => {
  console.error("\n[FATAL ERROR]", err);
  process.exit(1);
});
