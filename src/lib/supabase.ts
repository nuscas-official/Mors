import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const configured = Boolean(url && key);

export const supabase = createClient(url ?? 'http://localhost', key ?? 'missing', {
  auth: { persistSession: false },
});

export const PHOTO_BUCKET = 'group-photos';

export function photoUrl(path: string | null): string | null {
  if (!path) return null;
  // Local previews (the design gallery) pass a ready URL instead of a storage path.
  if (/^(blob|data|https?):/.test(path)) return path;
  return supabase.storage.from(PHOTO_BUCKET).getPublicUrl(path).data.publicUrl;
}
