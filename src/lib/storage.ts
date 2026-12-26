// Files live in private buckets, addressed as <household_id>/<name>, which
// is what the storage policies in the database package key on. Nothing is
// ever public: reading one mints a short-lived signed URL.

import { supabase } from './supabase'

export const BUCKETS = { items: 'item-images', documents: 'household-documents' } as const
export type Bucket = (typeof BUCKETS)[keyof typeof BUCKETS]

const safeName = (name: string) =>
  name.normalize('NFKD').replace(/[^\w.\- ]+/g, '').replace(/\s+/g, '-').slice(-80)

export async function uploadFile(bucket: Bucket, householdId: string, file: File) {
  const path = `${householdId}/${Date.now()}-${safeName(file.name)}`
  const { error } = await supabase.storage.from(bucket).upload(path, file, {
    cacheControl: '3600', upsert: false, contentType: file.type || undefined,
  })
  if (error) throw new Error(`Could not upload that file: ${error.message}`)
  return { path, bytes: file.size, mime: file.type }
}

/** Valid for a minute. A copied address stops working, by design. */
export async function signedUrl(bucket: Bucket, path: string, seconds = 60) {
  const { data, error } = await supabase.storage.from(bucket).createSignedUrl(path, seconds)
  if (error) throw new Error(`Could not open that file: ${error.message}`)
  return data.signedUrl
}

export async function removeFile(bucket: Bucket, path: string) {
  const { error } = await supabase.storage.from(bucket).remove([path])
  if (error) throw new Error(`Could not remove that file: ${error.message}`)
}
