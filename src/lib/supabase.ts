import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

/**
 * Null until both variables are set in `.env.local`.
 * The screens still use the browser demo store; they are not connected to this client yet.
 */
export const supabase = url && anonKey ? createClient(url, anonKey) : null
