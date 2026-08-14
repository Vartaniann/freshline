import { supabase } from "./supabaseClient";

// ---------- shops ----------
export async function getShops() {
  const { data, error } = await supabase
    .from("shops")
    .select("id, name, location, avg_minutes, chairs")
    .order("name");
  if (error) {
    console.error("getShops failed:", error.message);
    return [];
  }
  // normalize snake_case -> camelCase to match the UI's existing shape
  return data.map((s) => ({
    id: s.id,
    name: s.name,
    location: s.location,
    avgMinutes: s.avg_minutes,
    chairs: s.chairs,
  }));
}

// ---------- tickets ----------
export async function getTickets(shopId) {
  const { data, error } = await supabase
    .from("tickets")
    .select("id, number, name, status, chair, created_at")
    .eq("shop_id", shopId)
    .neq("status", "done")
    .order("number", { ascending: true });
  if (error) {
    console.error("getTickets failed:", error.message);
    return [];
  }
  return data.map((t) => ({
    id: t.id,
    number: t.number,
    name: t.name,
    status: t.status,
    chair: t.chair,
    joinedAt: new Date(t.created_at).getTime(),
  }));
}

// Atomic on the server: increments the shop's ticket counter and inserts
// the ticket in a single transaction, so two people joining at once never
// get the same number.
export async function joinQueue(shopId, name) {
  const { data, error } = await supabase
    .rpc("join_queue", { p_shop_id: shopId, p_name: name || "Guest" })
    .single();
  if (error) throw new Error(error.message);
  return {
    id: data.id,
    number: data.number,
    name: data.name,
    status: data.status,
    chair: data.chair,
    joinedAt: new Date(data.created_at).getTime(),
  };
}

export async function addWalkin(shopId, name) {
  return joinQueue(shopId, name || "Walk-in");
}

// Finds the next open chair and the earliest waiting ticket server-side,
// using SELECT ... FOR UPDATE SKIP LOCKED so two staff members tapping
// "call next" at once can't double-book a chair.
export async function callNext(shopId) {
  const { data, error } = await supabase.rpc("call_next", { p_shop_id: shopId });
  if (error) throw new Error(error.message);
  return data; // ticket row, or null if nobody was waiting / no chair free
}

export async function markDone(ticketId) {
  const { error } = await supabase.from("tickets").update({ status: "done" }).eq("id", ticketId);
  if (error) throw new Error(error.message);
}

export async function removeTicket(ticketId) {
  const { error } = await supabase.from("tickets").delete().eq("id", ticketId);
  if (error) throw new Error(error.message);
}

// Live updates: fires `onChange` whenever any ticket for this shop changes.
// Returns an unsubscribe function — call it in a useEffect cleanup.
export function subscribeToQueue(shopId, onChange) {
  const channel = supabase
    .channel(`tickets-${shopId}`)
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "tickets", filter: `shop_id=eq.${shopId}` },
      onChange
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}

// ---------- "my active ticket" (kept locally on the customer's device) ----------
export function getMyTicketId(shopId) {
  try {
    return localStorage.getItem(`freshline:myticket:${shopId}`);
  } catch (e) {
    return null;
  }
}

export function setMyTicketId(shopId, ticketId) {
  try {
    localStorage.setItem(`freshline:myticket:${shopId}`, ticketId);
  } catch (e) {}
}

export function clearMyTicketId(shopId) {
  try {
    localStorage.removeItem(`freshline:myticket:${shopId}`);
  } catch (e) {}
}

// people ahead of you get served `chairs` at a time, not one at a time
export function estimateWaitMinutes(peopleAhead, chairs, avgMinutes) {
  const activeChairs = Math.max(1, chairs || 1);
  return Math.ceil(peopleAhead / activeChairs) * avgMinutes;
}
