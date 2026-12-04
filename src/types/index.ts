export interface FirebaseClientConfig {
  apiKey?: string;
  authDomain?: string;
  projectId?: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId?: string;
  measurementId?: string;
}

export interface FirebaseReadinessStatus {
  isConfigured: boolean;
  projectId: string;
  isCorrectProject: boolean;
  missingKeys: string[];
  message: string;
}

export * from "./auth";
