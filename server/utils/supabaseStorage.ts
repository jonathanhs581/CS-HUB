import { createClient } from '@supabase/supabase-js'
import 'dotenv/config'

const supabaseUrl = process.env.SUPABASE_PROJECT_URL
const supabaseKey = process.env.SUPABASE_ANON_KEY

if (!supabaseUrl || !supabaseKey) {
  console.warn('[Supabase Storage] Missing SUPABASE_PROJECT_URL or SUPABASE_ANON_KEY in .env!')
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

  const { data: publicData } = supabase.storage
    .from('whatsapp-media')
    .getPublicUrl(fileName)

  console.log('UPLOAD SUCCESS:', publicData.publicUrl)
  return publicData.publicUrl
}
