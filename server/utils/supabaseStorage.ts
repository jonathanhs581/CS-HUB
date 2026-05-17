import { createClient } from '@supabase/supabase-js'
import 'dotenv/config'

const supabaseUrl = process.env.SUPABASE_PROJECT_URL
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY

if (!supabaseUrl || !supabaseKey) {
  console.warn('[Supabase Storage] Missing SUPABASE_PROJECT_URL or SUPABASE_SERVICE_ROLE_KEY/SUPABASE_ANON_KEY in .env!')
}

export const supabase = createClient(supabaseUrl || 'https://placeholder.supabase.co', supabaseKey || 'placeholder')

export async function uploadMedia(buffer: Buffer, fileName: string, mimeType: string): Promise<string> {
  if (!supabaseUrl || !supabaseKey) {
    throw new Error('Supabase credentials not configured in .env')
  }

  const { data, error } = await supabase.storage
    .from('whatsapp-media')
    .upload(fileName, buffer, {
      contentType: mimeType,
      upsert: false,
    })

  if (error) {
    throw new Error(`Supabase upload failed: ${error.message}`)
  }

  const storagePath = data.path || fileName
  console.log('UPLOAD SUCCESS:', storagePath)
  return `/media/${encodeURIComponent(storagePath)}`
}

export async function downloadMedia(fileName: string): Promise<Buffer> {
  if (!supabaseUrl || !supabaseKey) {
    throw new Error('Supabase credentials not configured in .env')
  }

  const { data, error } = await supabase.storage
    .from('whatsapp-media')
    .download(fileName)

  if (error) {
    throw new Error(`Supabase download failed: ${error.message}`)
  }

  return Buffer.from(await data.arrayBuffer())
}
