-- Notifications: the customer hears about everything that matters to their order, wherever they are.
--
-- Each notice is written once, as an in-app alert (the Alerts page on web and app, and a banner in
-- the app when it arrives), plus a delivery queued per channel: an email always, and a push
-- notification when the customer has a phone registered for them. A sender on the server (the web
-- app's dispatch route) works through the queue; this file only decides what is said and to whom.
--
-- Notices come from triggers on the records themselves, so a missing item reported from the picker
-- app, a status moved on in the admin or a refund the database settled by itself all notify alike.

-- ─── The alerts ──────────────────────────────────────────────────────────────────────────────
create table public.notifications (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('order', 'shortfall', 'refund', 'wallet')),
  title text not null check (char_length(title) between 1 and 120),
  body text not null check (char_length(body) between 1 and 500),
  -- Where it leads, on our own site and app only.
  href text check (href ~ '^/[A-Za-z0-9/_-]*$'),
  order_id uuid references public.orders (id) on delete cascade,
  -- The customer has to act (choose for a missing item).
  needs_action boolean not null default false,
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index notifications_user on public.notifications (user_id, created_at desc);
create index notifications_order on public.notifications (order_id);

alter table public.notifications enable row level security;
grant select on public.notifications to authenticated;
create policy notifications_read on public.notifications for select to authenticated
  using (user_id = (select auth.uid()) and private.is_account());

alter publication supabase_realtime add table public.notifications;
-- The wallet updates live too: money in from a swap made by staff, or out from another device.
alter publication supabase_realtime add table public.wallet_entries;

-- Marking read is the only change a customer makes, and only to their own.
create function public.notifications_mark_read(p_ids bigint[] default null) returns int
language plpgsql security definer set search_path = '' as $$
declare
  n int;
begin
  if not private.is_account() then
    return 0;
  end if;
  if p_ids is not null and cardinality(p_ids) > 200 then
    raise exception 'Mark at most 200 at a time' using errcode = 'PT422';
  end if;
  update public.notifications set read_at = now()
  where user_id = (select auth.uid()) and read_at is null and (p_ids is null or id = any (p_ids));
  get diagnostics n = row_count;
  return n;
end $$;

-- ─── Phones that take push notifications ─────────────────────────────────────────────────────
create table public.push_tokens (
  token text primary key check (token ~ '^Expo(nent)?PushToken\[[A-Za-z0-9_-]{8,120}\]$'),
  user_id uuid not null references auth.users (id) on delete cascade,
  platform text not null check (platform in ('ios', 'android')),
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);
create index push_tokens_user on public.push_tokens (user_id);
-- No client reads these; the functions below are the only way in.
alter table public.push_tokens enable row level security;

-- The app registers its phone after the customer turns notifications on. A phone belongs to whoever
-- signed in on it last, so a shared phone never gets someone else's notices.
create function public.push_token_register(p_token text, p_platform text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_account() then
    raise exception 'Sign in to turn on notifications' using errcode = 'PT403';
  end if;
  perform private.rate_limit('push_register:' || (select auth.uid())::text, 20, interval '1 hour');
  insert into public.push_tokens (token, user_id, platform)
  values (p_token, (select auth.uid()), p_platform)
  on conflict (token) do update set user_id = excluded.user_id, platform = excluded.platform, last_seen_at = now();
end $$;

-- Signing out, or turning notifications off.
create function public.push_token_remove(p_token text) returns void
language sql security definer set search_path = '' as $$
  delete from public.push_tokens where token = p_token and user_id = (select auth.uid())
$$;

-- ─── The queue ───────────────────────────────────────────────────────────────────────────────
create table public.notification_deliveries (
  id bigint generated always as identity primary key,
  notification_id bigint not null references public.notifications (id) on delete cascade,
  channel text not null check (channel in ('email', 'push')),
  status text not null default 'pending' check (status in ('pending', 'sending', 'sent', 'failed', 'skipped')),
  attempts int not null default 0,
  next_try_at timestamptz not null default now(),
  last_error text check (char_length(last_error) <= 500),
  sent_at timestamptz,
  unique (notification_id, channel)
);
create index notification_deliveries_due on public.notification_deliveries (next_try_at) where status = 'pending';
-- The sender uses the service key; no client sees the queue.
alter table public.notification_deliveries enable row level security;

-- Write a notice: the alert, and an email and push delivery for it.
create function private.notify(p_user uuid, p_kind text, p_title text, p_body text, p_href text, p_order uuid, p_needs_action boolean)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  new_id bigint;
begin
  if p_user is null or not exists (select 1 from auth.users u where u.id = p_user and not u.is_anonymous) then
    return;
  end if;
  insert into public.notifications (user_id, kind, title, body, href, order_id, needs_action)
  values (p_user, p_kind, left(p_title, 120), left(p_body, 500), p_href, p_order, p_needs_action)
  returning id into new_id;
  insert into public.notification_deliveries (notification_id, channel) values (new_id, 'email');
  if exists (select 1 from public.push_tokens where user_id = p_user) then
    insert into public.notification_deliveries (notification_id, channel) values (new_id, 'push');
  end if;
end $$;

-- The sender takes a batch: each row is locked so two senders never send the same notice twice.
create function public.notification_claim(p_limit int default 50)
returns table (delivery_id bigint, channel text, email text, push_tokens text[], title text, body text, href text, needs_action boolean)
language plpgsql security definer set search_path = '' as $$
begin
  -- A sender that died mid-send leaves rows in 'sending': try them again after five minutes.
  update public.notification_deliveries set status = 'pending'
  where status = 'sending' and next_try_at < now() - interval '5 minutes';
  return query
  with due as (
    select d.id from public.notification_deliveries d
    where d.status = 'pending' and d.next_try_at <= now()
    order by d.next_try_at
    limit least(greatest(p_limit, 1), 200)
    for update skip locked
  ),
  taken as (
    update public.notification_deliveries d
    set status = 'sending', attempts = d.attempts + 1, next_try_at = now()
    from due where d.id = due.id
    returning d.id, d.channel, d.notification_id
  )
  select t.id, t.channel, u.email::text,
         array(select p.token from public.push_tokens p where p.user_id = n.user_id order by p.last_seen_at desc limit 10),
         n.title, n.body, n.href, n.needs_action
  from taken t
  join public.notifications n on n.id = t.notification_id
  join auth.users u on u.id = n.user_id;
end $$;

-- How a send went. Failures are tried again a few times, further apart each time.
create function public.notification_settle(p_delivery bigint, p_outcome text, p_error text default null)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_outcome not in ('sent', 'failed', 'skipped') then
    raise exception 'Unknown outcome' using errcode = 'PT422';
  end if;
  update public.notification_deliveries d
  set status = case
        when p_outcome = 'failed' and d.attempts < 5 then 'pending'
        else p_outcome end,
      next_try_at = case when p_outcome = 'failed' then now() + (interval '1 minute' * power(3, d.attempts)) else d.next_try_at end,
      last_error = left(p_error, 500),
      sent_at = case when p_outcome = 'sent' then now() else d.sent_at end
  where d.id = p_delivery and d.status = 'sending';
end $$;

-- A phone the push service says no longer exists.
create function public.push_token_forget(p_token text) returns void
language sql security definer set search_path = '' as $$
  delete from public.push_tokens where token = p_token
$$;

-- ─── What is said ────────────────────────────────────────────────────────────────────────────
create function private.sa_time(p_at timestamptz) returns text
language sql immutable set search_path = '' as $$
  select to_char(p_at at time zone 'Africa/Johannesburg', 'FMDD Mon, HH24:MI')
$$;

-- An order moves on (paid, packed, on its way, ready, done, cancelled), or packing reports items
-- missing: one notice per report, however many items, so it hangs off the report's history entry.
create function private.notify_order_event() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  o public.orders;
  t text;
  b text;
  items int;
  one_name text;
  decide timestamptz;
  needs boolean := false;
  alert_kind text := 'order';
begin
  select * into o from public.orders where id = new.order_id;
  if not found then
    return null;
  end if;
  if new.kind = 'shortfall' then
    if new.note not like 'Missing at packing:%' then
      return null;
    end if;
    -- The items this report added: written in this same transaction, so stamped with the same now().
    select count(*)::int, min(l.name), min(s.decide_by) into items, one_name, decide
    from public.order_shortfalls s join public.order_lines l on l.order_id = s.order_id and l.position = s.position
    where s.order_id = o.id and s.reported_at = now();
    if items = 0 then
      return null;
    end if;
    t := case when items = 1 then format('We couldn''t find %s', one_name) else format('We couldn''t find %s items in %s', items, o.number) end;
    b := format('Order %s waits for your choice: an alternative, waiting for it, or a refund. Choose by %s, or we refund it.',
      o.number, private.sa_time(decide));
    needs := true;
    alert_kind := 'shortfall';
  elsif new.kind = 'paid' then
    t := format('Order %s is confirmed', o.number);
    b := 'We have your payment. We''ll let you know as soon as it''s packed.';
  elsif new.kind = 'cancelled' then
    t := format('Order %s is cancelled', o.number);
    b := coalesce(nullif(new.note, ''), 'Your order was cancelled.');
  elsif new.kind = 'status' then
    case new.status::text
      when 'packed' then
        t := format('Order %s is packed', o.number);
        b := case when o.fulfilment = 'collect' then 'It''s nearly ready for you to collect. We''ll tell you when it is.'
                  else 'It''s packed and waiting for the courier.' end;
      when 'shipped' then
        t := format('Order %s is with the courier', o.number);
        b := 'It''s on its way. We''ll tell you when it''s out for delivery.';
      when 'out_for_delivery' then
        t := format('Order %s is out for delivery', o.number);
        b := 'It arrives today.';
      when 'delivered' then
        t := format('Order %s is delivered', o.number);
        b := 'Enjoy! If anything isn''t right, you can ask for a return from the order page.';
      when 'ready' then
        t := format('Order %s is ready to collect', o.number);
        b := 'Bring your order number when you come in.';
      when 'collected' then
        t := format('Order %s is collected', o.number);
        b := 'Thanks for shopping with us.';
      else
        return null;
    end case;
  else
    return null;
  end if;
  perform private.notify(o.user_id, alert_kind, t, b, '/orders/' || o.number, o.id, needs);
  return null;
end $$;
create trigger order_events_notify after insert on public.order_events
  for each row when (new.kind in ('paid', 'status', 'cancelled', 'shortfall')) execute function private.notify_order_event();

-- No answer in time: the database refunded the item by itself.
create function private.notify_shortfall_auto_refund() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  o public.orders;
  item text;
begin
  select * into o from public.orders where id = new.order_id;
  select name into item from public.order_lines where order_id = new.order_id and position = new.position;
  perform private.notify(o.user_id, 'refund', format('We''re refunding %s', private.rand(new.refund_cents)),
    format('We didn''t hear from you in time about %s × %s in order %s, so it''s refunded back to how you paid. The rest of your order goes ahead.',
      new.qty, item, o.number),
    '/orders/' || o.number, o.id, false);
  return null;
end $$;
create trigger order_shortfalls_auto_refund_notify after update on public.order_shortfalls
  for each row when (old.choice is null and new.chosen_by = 'auto' and new.refund_cents > 0)
  execute function private.notify_shortfall_auto_refund();

-- Money into the wallet, or on its way back out.
create function private.notify_wallet() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.kind = 'credit' then
    perform private.notify(new.user_id, 'wallet', format('%s is in your wallet', private.rand(new.cents)),
      left(new.note || '. Take it out any time: it goes back to how you paid.', 500), '/account/credits', new.order_id, false);
  elsif new.kind = 'withdrawal' then
    perform private.notify(new.user_id, 'wallet', format('%s is on its way back to you', private.rand(-new.cents)),
      left(new.note || '. It goes back to the card or account you paid with.', 500), '/account/credits', new.order_id, false);
  end if;
  return null;
end $$;
create trigger wallet_entries_notify after insert on public.wallet_entries
  for each row when (new.kind in ('credit', 'withdrawal')) execute function private.notify_wallet();

-- ─── Grants ──────────────────────────────────────────────────────────────────────────────────
revoke execute on function private.notify(uuid, text, text, text, text, uuid, boolean), private.sa_time(timestamptz),
  private.notify_order_event(), private.notify_shortfall_auto_refund(), private.notify_wallet()
  from public, anon, authenticated;
revoke execute on function public.notifications_mark_read(bigint[]), public.push_token_register(text, text), public.push_token_remove(text)
  from public, anon;
grant execute on function public.notifications_mark_read(bigint[]), public.push_token_register(text, text), public.push_token_remove(text)
  to authenticated;
-- The sender only: never a browser or the app.
revoke execute on function public.notification_claim(int), public.notification_settle(bigint, text, text), public.push_token_forget(text)
  from public, anon, authenticated;
grant execute on function public.notification_claim(int), public.notification_settle(bigint, text, text), public.push_token_forget(text)
  to service_role;
