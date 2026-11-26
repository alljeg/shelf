// Public settings for Shelf. These are safe to publish: the "publishable" (anon) key only
// lets people try to sign in. Your entries are protected by Row Level Security in Supabase,
// so each signed-in person can only ever read their own rows.
// Your Anthropic API key is NOT here — you type it into Settings on each device.
export const SUPABASE_URL = "https://olyejjhtnqabjvuffbsb.supabase.co";
export const SUPABASE_ANON_KEY = "sb_publishable_5XQVkSxOwj6gVPzRcnTg9A_TNofdEwh";
export const CLAUDE_MODEL = "claude-opus-5-5";
