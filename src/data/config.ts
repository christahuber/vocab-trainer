// Both values are meant to be public: they only identify the project. Access is
// controlled by the login and by the database rules in supabase/setup.sql.
export const SUPABASE_URL =
  process.env.EXPO_PUBLIC_SUPABASE_URL ?? 'https://xvnuclfabiqpztsozlbq.supabase.co';
export const SUPABASE_PUBLISHABLE_KEY =
  process.env.EXPO_PUBLIC_SUPABASE_KEY ?? 'sb_publishable_d6wSh7j9idOVW9sjg93iBw_OLHGjL6O';
