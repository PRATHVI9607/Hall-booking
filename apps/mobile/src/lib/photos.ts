/** Public URL of a `hall-photos` object (bucket is public-read, PRD §10.8). */
export function photoUrl(path: string): string {
  return `${process.env.EXPO_PUBLIC_SUPABASE_URL}/storage/v1/object/public/hall-photos/${path
    .split('/')
    .map(encodeURIComponent)
    .join('/')}`;
}
