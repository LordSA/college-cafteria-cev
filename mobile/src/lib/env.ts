export interface AppEnv {
  apiUrl: string;
  webUrl: string;
  supabaseUrl: string;
  supabaseKey: string;
  googleWebClientId: string;
  hasRequiredEnv: boolean;
  missingVars: string[];
}

function readEnv(value: string | undefined): string {
  return typeof value === 'string' ? value.trim() : '';
}

export function getAppEnv(): AppEnv {
  const apiUrl = readEnv(process.env.EXPO_PUBLIC_API_URL).replace(/\/+$/, '');
  const webUrl =
    readEnv(process.env.EXPO_PUBLIC_WEB_URL).replace(/\/+$/, '') || 'https://cafeteriacev.pages.dev';
  const supabaseUrl = readEnv(process.env.EXPO_PUBLIC_SUPABASE_URL).replace(/\/+$/, '');
  const supabaseKey =
    readEnv(process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY) ||
    readEnv(process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY);
  const googleWebClientId = readEnv(process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID);

  const missingVars: string[] = [];
  if (!apiUrl) missingVars.push('EXPO_PUBLIC_API_URL');
  if (!supabaseUrl) missingVars.push('EXPO_PUBLIC_SUPABASE_URL');
  if (!supabaseKey) missingVars.push('EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY');

  return {
    apiUrl,
    webUrl,
    supabaseUrl,
    supabaseKey,
    googleWebClientId,
    hasRequiredEnv: missingVars.length === 0,
    missingVars,
  };
}
