const SUPABASE_URL = 'https://vztkaqeqjmreofqccato.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_pJHkld77PzfNsSxShOXakA_w5wRNtWw';

const supabase = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// ─── 세션 ───────────────────────────────────────────────
function getMe() {
  const raw = localStorage.getItem('dating_me');
  return raw ? JSON.parse(raw) : null;
}

function saveMe(profile) {
  localStorage.setItem('dating_me', JSON.stringify(profile));
}

function requireLogin() {
  const me = getMe();
  if (!me) { location.href = 'index.html'; return null; }
  return me;
}

// ─── 프로필 ─────────────────────────────────────────────
async function uploadPhoto(file, userId) {
  const ext = file.name.split('.').pop();
  const path = `${userId}.${ext}`;
  const { error } = await supabase.storage
    .from('avatars')
    .upload(path, file, { upsert: true });
  if (error) throw error;
  const { data } = supabase.storage.from('avatars').getPublicUrl(path);
  return data.publicUrl;
}

async function fetchProfiles(myId, myGender) {
  const opposite = myGender === 'male' ? 'female' : 'male';

  const { data: likedIds } = await supabase
    .from('likes')
    .select('to_id')
    .eq('from_id', myId);

  const exclude = [myId, ...(likedIds || []).map(r => r.to_id)];

  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('gender', opposite)
    .not('id', 'in', `(${exclude.join(',')})`)
    .order('created_at', { ascending: false })
    .limit(30);

  if (error) throw error;
  return data || [];
}

// ─── 좋아요 / 매칭 ───────────────────────────────────────
async function sendLike(fromId, toId) {
  await supabase.from('likes').insert({ from_id: fromId, to_id: toId });

  const { data } = await supabase
    .from('likes')
    .select('id')
    .eq('from_id', toId)
    .eq('to_id', fromId)
    .maybeSingle();

  if (data) {
    const { data: match } = await supabase
      .from('matches')
      .insert({ user1_id: fromId, user2_id: toId })
      .select()
      .single();
    return match;
  }
  return null;
}

async function fetchMatches(myId) {
  const { data, error } = await supabase
    .from('matches')
    .select(`
      id, created_at,
      user1:profiles!matches_user1_id_fkey(id, nickname, photo_url),
      user2:profiles!matches_user2_id_fkey(id, nickname, photo_url)
    `)
    .or(`user1_id.eq.${myId},user2_id.eq.${myId}`)
    .order('created_at', { ascending: false });

  if (error) throw error;
  return (data || []).map(m => ({
    matchId: m.id,
    createdAt: m.created_at,
    partner: m.user1.id === myId ? m.user2 : m.user1
  }));
}

// ─── 메시지 ─────────────────────────────────────────────
async function fetchMessages(matchId) {
  const { data, error } = await supabase
    .from('messages')
    .select('*, sender:profiles!messages_sender_id_fkey(nickname)')
    .eq('match_id', matchId)
    .order('created_at', { ascending: true });

  if (error) throw error;
  return data || [];
}

async function sendMessage(matchId, senderId, content) {
  const { data, error } = await supabase
    .from('messages')
    .insert({ match_id: matchId, sender_id: senderId, content })
    .select()
    .single();
  if (error) throw error;
  return data;
}
