export interface SuperAdminClaims {
  superAdmin: boolean;
  role?: string;
  [key: string]: unknown;
}

export interface AuthenticatedAdmin {
  uid: string;
  email: string | null;
  emailVerified?: boolean;
  customClaims: SuperAdminClaims;
}

export type AuthErrorCode =
  | "UNAUTHENTICATED"
  | "UNAUTHORIZED"
  | "SESSION_EXPIRED"
  | "SESSION_REVOKED"
  | "INVALID_CREDENTIALS"
  | "ACCOUNT_DISABLED"
  | "TOO_MANY_ATTEMPTS"
  | "CONFIG_ERROR"
  | "FIREBASE_PERMISSION_DENIED"
  | "FIREBASE_AUTH_ERROR"
  | "SESSION_CREATION_FAILED"
  | "UNKNOWN_ERROR";

export interface SessionValidationResult {
  isValid: boolean;
  admin?: AuthenticatedAdmin;
  error?: string;
  code?: AuthErrorCode;
}

export interface LoginCredentials {
  email: string;
  password: string;
  rememberMe?: boolean;
}

export interface AuthApiResponse {
  success: boolean;
  message?: string;
  user?: {
    uid: string;
    email: string | null;
    role?: string;
  };
  error?: string;
  code?: AuthErrorCode;
}
