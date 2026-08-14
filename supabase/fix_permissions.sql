-- Fix: join_queue and call_next need to update internal counters/state
-- (shops.next_number, tickets.chair) even though customers themselves
-- aren't allowed to edit shops directly. SECURITY DEFINER makes these
-- specific functions run with the database owner's permissions instead
-- of the caller's, which is the standard safe way to do this.

alter function join_queue(text, text) security definer set search_path = public;
alter function call_next(text) security definer set search_path = public;
