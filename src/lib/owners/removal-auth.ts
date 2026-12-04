import type { Auth } from "firebase-admin/auth";

export async function disableOwnerAuthentication(auth: Auth, uid: string): Promise<void> {
  const user = await auth.getUser(uid).catch((error: unknown) => {
    if (errorCode(error) === "auth/user-not-found") return null;
    throw error;
  });
  if (user && !user.disabled) await auth.updateUser(uid, { disabled: true });
}

export async function deleteOwnerAuthentication(auth: Auth, uid: string): Promise<void> {
  try {
    await auth.deleteUser(uid);
  } catch (error) {
    if (errorCode(error) !== "auth/user-not-found") throw error;
  }

  try {
    await auth.getUser(uid);
  } catch (error) {
    if (errorCode(error) === "auth/user-not-found") return;
    throw error;
  }
  throw new Error("The Firebase Authentication account still exists after deletion.");
}

function errorCode(error: unknown): string | null {
  return typeof error === "object" && error !== null && "code" in error &&
    typeof error.code === "string" ? error.code : null;
}
