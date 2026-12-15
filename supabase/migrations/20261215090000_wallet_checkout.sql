-- Paying with the wallet.
--
-- At checkout a shopper can put their wallet towards the order. The database decides how much (the
-- whole balance, up to the order total), takes it when the order is created, and gives it back if
-- the order expires or staff cancel it unpaid. When the wallet covers everything, the order is paid
-- there and then: wallet money is money a verified provider payment already brought in, and only
-- these database functions move it, so nothing a client says is trusted.
--
-- Where wallet money came from matters, because taking it out is a refund to the card that paid the
-- order it came from. So spending is recorded against the orders the money came from (oldest first,
-- like withdrawals), and whatever an order later gives back (a refund, the difference on a cheaper
-- swap) goes back to the wallet first, up to what that order took from it, and only the rest to the
-- card. A card is never refunded more than it paid.

-- ─── Columns and rules ───────────────────────────────────────────────────────────────────────
alter table public.orders add column wallet_cents int not null default 0;
alter table public.orders add constraint orders_wallet_cents check (wallet_cents between 0 and total_cents);
comment on column public.orders.wallet_cents is 'Paid from the wallet at checkout. The provider is paid total_cents - wallet_cents.';

alter table public.payments drop constraint payments_provider_check;
alter table public.payments add constraint payments_provider_check
  check (provider in ('payfast', 'yoco', 'payflex', 'mock', 'wallet'));

-- spend: wallet money put towards for_order (negative, against the order the money came from).
-- return: given back from for_order (positive, against the same source order).
alter table public.wallet_entries add column for_order uuid references public.orders (id) on delete restrict;
create index wallet_entries_for_order on public.wallet_entries (for_order) where for_order is not null;
alter table public.wallet_entries drop constraint wallet_entries_kind_check;
alter table public.wallet_entries drop constraint wallet_entries_check;
alter table public.wallet_entries add constraint wallet_entries_kind_check
  check (kind in ('credit', 'withdrawal', 'reversal', 'spend', 'return'));
alter table public.wallet_entries add constraint wallet_entries_sign check ((kind in ('credit', 'return')) = (cents > 0));
alter table public.wallet_entries add constraint wallet_entries_for_order check (kind not in ('spend', 'return') or for_order is not null);

-- How much of the balance goes towards a total. PayFast won't take less than R5.00, so the wallet
-- never leaves less than that to pay by card: it covers everything, or leaves at least R5.00.
-- The checkout pages show the same rule (walletToApply in @alert/core/orders) as a preview only.
create function private.wallet_to_apply(p_total int, p_balance int) returns int
language sql immutable set search_path = '' as $$
  select case
    when p_balance <= 0 or p_total <= 0 then 0
    when p_balance >= p_total then p_total
    when p_total - p_balance >= 500 then p_balance
    else greatest(p_total - 500, 0)
  end
$$;

-- ─── Moving wallet money (callers hold private.wallet_lock for the customer) ─────────────────
create function private.wallet_spend(p_user uuid, p_order uuid, p_number text, p_cents int) returns void
language plpgsql security definer set search_path = '' as $$
declare
  left_to_take int := p_cents;
  take int;
  src record;
begin
  for src in
    select w.order_id, sum(w.cents)::int as cents
    from public.wallet_entries w
    where w.user_id = p_user
    group by w.order_id
    having sum(w.cents) > 0
    order by min(w.at), w.order_id
  loop
    exit when left_to_take = 0;
    take := least(src.cents, left_to_take);
    insert into public.wallet_entries (user_id, order_id, for_order, kind, cents, note)
    values (p_user, src.order_id, p_order, 'spend', -take, format('Paid towards %s', p_number));
    left_to_take := left_to_take - take;
  end loop;
  if left_to_take > 0 then
    raise exception 'Not enough in the wallet' using errcode = 'PT409';
  end if;
end $$;

-- Gives back up to p_cents of what p_order still holds of the wallet, to the orders that money came
-- from. Returns how much went back.
create function private.wallet_give_back(p_order uuid, p_cents int, p_shortfall bigint, p_note text) returns int
language plpgsql security definer set search_path = '' as $$
declare
  owner uuid;
  left_to_give int := p_cents;
  give int;
  src record;
begin
  if p_cents is null or p_cents <= 0 then
    return 0;
  end if;
  select user_id into owner from public.orders where id = p_order;
  for src in
    select w.order_id, (-sum(w.cents))::int as cents
    from public.wallet_entries w
    where w.for_order = p_order
    group by w.order_id
    having sum(w.cents) < 0
    order by max(w.id) desc
  loop
    exit when left_to_give = 0;
    give := least(src.cents, left_to_give);
    insert into public.wallet_entries (user_id, order_id, for_order, shortfall_id, kind, cents, note)
    values (owner, src.order_id, p_order, p_shortfall, 'return', give, left(p_note, 300));
    left_to_give := left_to_give - give;
  end loop;
  return p_cents - left_to_give;
end $$;

-- ─── Marking an order paid (shared by provider payments and the wallet) ──────────────────────
create function private.order_mark_paid(p_order uuid, p_provider text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  o public.orders;
  line record;
  covered int;
  free int;
  any_short boolean := false;
begin
  select * into o from public.orders where id = p_order for update;

  perform 1 from public.stock_levels sl
  where sl.variant_id in (select variant_id from public.order_lines where order_id = p_order)
  order by sl.variant_id
  for update;

  for line in
    select ol.position, ol.variant_id, ol.qty, ol.product_slug,
           (select h.qty from public.stock_holds h where h.order_id = p_order and h.variant_id = ol.variant_id
              and h.expires_at > clock_timestamp()) as held,
           (select l.location_id from public.stock_holds l where l.order_id = p_order and l.variant_id = ol.variant_id limit 1) as hold_location
    from public.order_lines ol where ol.order_id = p_order order by ol.variant_id
  loop
    covered := least(coalesce(line.held, 0), line.qty);
    if covered < line.qty then
      -- The payment window lapsed; take what's still free, if anything.
      select greatest(sl.on_hand - coalesce((
               select sum(h.qty) from public.stock_holds h
               where h.variant_id = line.variant_id and h.location_id = sl.location_id
                 and h.expires_at > clock_timestamp() and h.order_id is distinct from p_order), 0)
             - p.online_buffer, 0)
      into free
      from public.stock_levels sl
      join public.variants v on v.id = sl.variant_id
      join public.products p on p.id = v.product_id
      where sl.variant_id = line.variant_id and sl.location_id = coalesce(line.hold_location, private.online_location());
      covered := covered + least(coalesce(free, 0), line.qty - covered);
    end if;
    if covered < line.qty then
      any_short := true;
      update public.order_lines set short_qty = line.qty - covered where order_id = p_order and position = line.position;
    end if;
    if covered > 0 then
      insert into public.stock_movements (variant_id, location_id, kind, qty, reference, actor)
      values (line.variant_id, coalesce(line.hold_location, private.online_location()), 'sale', -covered, o.number, null);
    end if;
  end loop;

  delete from public.stock_holds where order_id = p_order;
  update public.orders set status = 'paid', paid_at = now() where id = p_order;
  insert into public.order_events (order_id, kind, status, note) values (p_order, 'paid', 'paid', p_provider);
  if any_short then
    insert into public.order_events (order_id, kind, status, note)
    values (p_order, 'shortfall', 'paid', 'Some items sold out before payment arrived.');
  end if;
  return jsonb_build_object('status', 'paid', 'shortfall', any_short);
end $$;

-- ─── Provider payments: the provider is owed the total less the wallet part ──────────────────
create or replace function public.order_record_payment(
  p_order uuid, p_provider text, p_provider_ref text, p_amount_cents int, p_outcome text
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  o public.orders;
  due int;
  owed int;
  balance int;
begin
  -- Wallet payments happen inside order_create only.
  if p_provider = 'wallet' then
    raise exception 'Not a provider' using errcode = 'PT422';
  end if;
  select * into o from public.orders where id = p_order for update;
  if not found then
    raise exception 'No such order' using errcode = 'PT404';
  end if;

  -- Exactly once per provider transaction: a replayed notification changes nothing.
  insert into public.payments (order_id, provider, provider_ref, amount_cents, outcome)
  values (p_order, p_provider, p_provider_ref, p_amount_cents, p_outcome)
  on conflict (provider, provider_ref) do nothing;
  if not found then
    return jsonb_build_object('status', o.status, 'replayed', true);
  end if;

  if p_outcome = 'failed' then
    insert into public.order_events (order_id, kind, status, note) values (p_order, 'payment_failed', o.status, p_provider);
    return jsonb_build_object('status', o.status);
  end if;

  due := o.total_cents - o.wallet_cents;
  if p_amount_cents <> due then
    insert into public.order_events (order_id, kind, status, note)
    values (p_order, 'amount_mismatch', o.status, format('Paid %s, expected %s', p_amount_cents, due));
    return jsonb_build_object('status', o.status, 'mismatch', true);
  end if;
  if o.status not in ('awaiting_payment', 'expired') then
    -- Real money for an order that can't take it: a second payment, or a payment after staff
    -- cancelled. Nothing changes on the order; staff see it and refund it.
    insert into public.order_events (order_id, kind, status, note)
    values (p_order, 'refund_due', o.status,
            format('%s payment %s of %s arrived while the order was %s. Refund it.', p_provider, p_provider_ref, p_amount_cents, o.status));
    return jsonb_build_object('status', o.status, 'refund_due', true);
  end if;

  -- Stock before the wallet, the order order_create locks them in.
  perform 1 from public.stock_levels sl
  where sl.variant_id in (select variant_id from public.order_lines where order_id = p_order)
  order by sl.variant_id
  for update;

  -- A late payment for an expired order: expiry gave the wallet part back, so take it again.
  if o.status = 'expired' and o.wallet_cents > 0 then
    perform private.wallet_lock(o.user_id);
    select o.wallet_cents - coalesce(-sum(cents), 0) into owed from public.wallet_entries where for_order = p_order;
    if owed > 0 then
      select coalesce(sum(cents), 0) into balance from public.wallet_entries where user_id = o.user_id;
      if balance < owed then
        insert into public.order_events (order_id, kind, status, note)
        values (p_order, 'refund_due', o.status,
                format('%s payment %s of %s arrived after the order expired, and the %s from the wallet has been used since. Refund it.',
                       p_provider, p_provider_ref, p_amount_cents, private.rand(owed)));
        return jsonb_build_object('status', o.status, 'refund_due', true);
      end if;
      perform private.wallet_spend(o.user_id, p_order, o.number, owed);
    end if;
  end if;

  return private.order_mark_paid(p_order, p_provider);
end $$;

-- ─── Creating an order: optionally with the wallet ───────────────────────────────────────────
drop function public.order_create(uuid, text, text, text, jsonb, jsonb, jsonb, int, int);

create function public.order_create(
  p_user uuid, p_channel text, p_fulfilment text, p_payment text, p_contact jsonb, p_address jsonb,
  p_lines jsonb, p_delivery_cents int, p_payment_minutes int default 30, p_use_wallet boolean default false
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  cart uuid;
  subtotal int;
  new_order public.orders;
  bad int;
  balance int;
  applied int := 0;
  paid boolean := false;
begin
  if not exists (select 1 from auth.users u where u.id = p_user and not u.is_anonymous) then
    raise exception 'Orders need a signed-in account' using errcode = 'PT403';
  end if;
  if jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'Nothing to order' using errcode = 'PT422';
  end if;
  if p_payment_minutes not between 5 and 60 then
    raise exception 'Invalid payment window' using errcode = 'PT422';
  end if;

  select id into cart from public.carts where owner_id = p_user and status = 'active' for update;
  if cart is null then
    raise exception 'Your bag is empty' using errcode = 'PT409';
  end if;

  -- Lock the SKUs in the bag, in variant order (the bag functions' lock order).
  perform 1 from public.stock_levels sl
  where sl.variant_id in (select variant_id from public.cart_lines where cart_id = cart)
  order by sl.variant_id
  for update;

  -- The priced lines must be exactly the bag, every line still fully held.
  select count(*) into bad
  from (
    select (l ->> 'variant_id')::uuid as variant_id, (l ->> 'qty')::int as qty
    from jsonb_array_elements(p_lines) l
  ) want
  full join (select * from public.cart_lines where cart_id = cart) cl on cl.variant_id = want.variant_id
  left join public.stock_holds h on h.cart_id = cart and h.kind = 'bag' and h.variant_id = cl.variant_id
  where want.variant_id is null or cl.variant_id is null or want.qty <> cl.qty
     or h.id is null or h.qty < cl.qty or h.expires_at <= clock_timestamp();
  if bad > 0 then
    raise exception 'Your bag changed. Check it, then try again.' using errcode = 'PT409';
  end if;

  select sum((l ->> 'qty')::int * (l ->> 'unit_price_cents')::int) into subtotal from jsonb_array_elements(p_lines) l;

  insert into public.orders (user_id, channel, fulfilment, payment_method, contact, address,
                             subtotal_cents, delivery_cents, total_cents, payment_expires_at)
  values (p_user, p_channel, p_fulfilment, p_payment, p_contact, p_address,
          subtotal, p_delivery_cents, subtotal + p_delivery_cents,
          clock_timestamp() + make_interval(mins => p_payment_minutes))
  returning * into new_order;

  insert into public.order_lines (order_id, position, variant_id, sku, product_slug, option_key, name, option_label,
                                  qty, unit_price_cents, line_total_cents)
  select new_order.id, (ord - 1)::int, (l ->> 'variant_id')::uuid, l ->> 'sku', l ->> 'product_slug', l ->> 'option_key',
         l ->> 'name', l ->> 'option_label', (l ->> 'qty')::int, (l ->> 'unit_price_cents')::int,
         (l ->> 'qty')::int * (l ->> 'unit_price_cents')::int
  from jsonb_array_elements(p_lines) with ordinality as x(l, ord);

  -- The bag's holds become this order's holds for the payment window.
  update public.stock_holds
  set kind = 'order', cart_id = null, order_id = new_order.id, expires_at = new_order.payment_expires_at
  where cart_id = cart and kind = 'bag';
  delete from public.cart_lines where cart_id = cart;
  update public.carts set holds_expire_at = null, updated_at = now() where id = cart;

  insert into public.order_events (order_id, kind, status, actor) values (new_order.id, 'created', 'awaiting_payment', p_user);

  -- The wallet, if asked: the balance as it is now, under the customer's wallet lock.
  if p_use_wallet then
    perform private.wallet_lock(p_user);
    select coalesce(sum(cents), 0) into balance from public.wallet_entries where user_id = p_user;
    applied := private.wallet_to_apply(new_order.total_cents, balance);
    if applied > 0 then
      update public.orders set wallet_cents = applied where id = new_order.id;
      perform private.wallet_spend(p_user, new_order.id, new_order.number, applied);
      if applied = new_order.total_cents then
        insert into public.payments (order_id, provider, provider_ref, amount_cents, outcome)
        values (new_order.id, 'wallet', new_order.number, applied, 'paid');
        perform private.order_mark_paid(new_order.id, 'wallet');
        paid := true;
      end if;
    end if;
  end if;

  return jsonb_build_object('id', new_order.id, 'number', new_order.number, 'totalCents', new_order.total_cents,
                            'walletCents', applied, 'dueCents', new_order.total_cents - applied, 'paid', paid,
                            'paymentExpiresAt', new_order.payment_expires_at);
end $$;

-- ─── Unpaid orders that close give the wallet back ───────────────────────────────────────────
create or replace function private.sweep_expired() returns void
language plpgsql security definer set search_path = '' as $$
declare
  o record;
begin
  delete from public.stock_holds where kind = 'bag' and expires_at < now() - interval '1 minute';
  update public.carts set holds_expire_at = null
  where status = 'active' and holds_expire_at < now() - interval '1 minute';
  delete from private.rate_windows where window_start < now() - interval '1 hour';
  delete from private.bag_handoffs where expires_at < now();
  -- Unpaid orders past their payment window give their stock (and any wallet money) back.
  for o in
    update public.orders set status = 'expired'
    where status = 'awaiting_payment' and payment_expires_at < now() - interval '1 minute'
    returning id, number, user_id, wallet_cents
  loop
    delete from public.stock_holds where order_id = o.id;
    insert into public.order_events (order_id, kind, status) values (o.id, 'expired', 'expired');
    if o.wallet_cents > 0 then
      perform private.wallet_lock(o.user_id);
      perform private.wallet_give_back(o.id, o.wallet_cents, null, format('%s wasn''t paid in time', o.number));
    end if;
  end loop;
end $$;

create or replace function public.order_cancel_unpaid(p_order uuid, p_reason text)
returns public.order_status
language plpgsql security definer set search_path = '' as $$
declare
  o public.orders;
begin
  if not private.staff_can('{order_handler}') then
    raise exception 'Order updates need an MFA-verified order handler' using errcode = 'PT403';
  end if;
  if p_reason is null or char_length(trim(p_reason)) < 3 then
    raise exception 'Say why the order is being cancelled' using errcode = 'PT422';
  end if;
  select * into o from public.orders where id = p_order for update;
  if not found then
    raise exception 'No such order' using errcode = 'PT404';
  end if;
  if o.status <> 'awaiting_payment' then
    raise exception 'Only unpaid orders can be cancelled here' using errcode = 'PT409';
  end if;

  delete from public.stock_holds where order_id = p_order;
  update public.orders set status = 'cancelled' where id = p_order;
  insert into public.order_events (order_id, kind, status, note, actor)
  values (p_order, 'cancelled', 'cancelled', trim(p_reason), (select auth.uid()));
  if o.wallet_cents > 0 then
    perform private.wallet_lock(o.user_id);
    perform private.wallet_give_back(p_order, o.wallet_cents, null, format('%s was cancelled', o.number));
  end if;
  perform private.audit_event('order_cancel', 'orders', o.number, jsonb_build_object('reason', p_reason));
  return 'cancelled';
end $$;

-- ─── Refunds: back to the wallet first, up to what the order took from it ────────────────────
create or replace function private.shortfall_refund_due(p_order uuid, p_cents int, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  o public.orders;
  back int := 0;
  reason text := coalesce(substring(p_note from ': (.*)$'), p_note);
begin
  if p_cents is null or p_cents <= 0 then
    return;
  end if;
  select * into o from public.orders where id = p_order;
  if o.wallet_cents > 0 then
    perform private.wallet_lock(o.user_id);
    back := private.wallet_give_back(p_order, p_cents, null, format('Back from %s: %s', o.number, reason));
  end if;
  if p_cents > back then
    insert into public.order_events (order_id, kind, status, note, actor)
    values (p_order, 'refund_due', o.status, left(case when back > 0
      then format('%s refund due (%s went back to their wallet): %s', private.rand(p_cents - back), private.rand(back), reason)
      else p_note end, 500), (select auth.uid()));
  end if;
end $$;

-- ─── The shortfall choice: the difference goes wallet-first too, and undoing it is exact ─────
create or replace function public.order_choose_shortfall(p_shortfall bigint, p_choice text, p_alternative uuid default null)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  s public.order_shortfalls;
  o public.orders;
  opt public.order_shortfall_options;
  line_name text;
  staff boolean := private.staff_can('{order_handler}');
  available int;
  refund int := 0;
  credit int := 0;
  back int := 0;
  on_source int;
  src record;
begin
  if p_choice not in ('alternative', 'wait', 'refund') then
    raise exception 'Choose an alternative, wait, or a refund' using errcode = 'PT422';
  end if;
  select * into s from public.order_shortfalls where id = p_shortfall;
  if not found then
    raise exception 'No such item' using errcode = 'PT404';
  end if;
  select * into o from public.orders where id = s.order_id for update;
  if not staff and not (o.user_id = (select auth.uid()) and private.is_account()) then
    raise exception 'No such item' using errcode = 'PT404';
  end if;

  perform private.settle_shortfalls(s.order_id);
  select * into s from public.order_shortfalls where id = p_shortfall for update;
  select status into o.status from public.orders where id = s.order_id;
  if o.status <> 'paid' then
    raise exception 'This order has moved on, so this can''t change now' using errcode = 'PT409';
  end if;
  if s.choice = p_choice and (p_choice <> 'alternative' or p_alternative is null or p_alternative = s.alternative_variant_id) then
    return jsonb_build_object('choice', s.choice, 'refund_cents', s.refund_cents, 'credit_cents', s.credit_cents);
  end if;
  if s.choice is not null and not staff and s.choice <> 'wait' then
    raise exception 'That choice is already made' using errcode = 'PT409';
  end if;
  if s.choice = 'refund' and s.refund_cents > 0 then
    raise exception 'A refund already owed can''t be taken back here' using errcode = 'PT409';
  end if;
  select name into line_name from public.order_lines where order_id = s.order_id and position = s.position;

  -- Which offer: the one named, or the only one.
  if p_choice = 'alternative' then
    if p_alternative is not null then
      select * into opt from public.order_shortfall_options where shortfall_id = s.id and variant_id = p_alternative;
    elsif (select count(*) from public.order_shortfall_options where shortfall_id = s.id) = 1 then
      select * into opt from public.order_shortfall_options where shortfall_id = s.id;
    end if;
    if opt.variant_id is null then
      raise exception 'Choose one of the alternatives offered' using errcode = 'PT422';
    end if;
    select a.available into available from public.get_availability(array[opt.variant_id]) a;
    if coalesce(available, 0) < s.qty then
      raise exception 'Sorry, that alternative has just sold out. Choose another, or to wait, or a refund.' using errcode = 'PT409';
    end if;
  end if;

  -- Undo what the previous choice committed (staff only: customers can't leave an alternative).
  if s.choice = 'alternative' then
    insert into public.stock_movements (variant_id, location_id, kind, qty, reference, note, actor)
    values (s.alternative_variant_id, private.online_location(), 'adjust', s.qty, o.number, 'Alternative not sent after all', (select auth.uid()));
    if s.credit_cents > 0 then
      -- Take back exactly the wallet entries this swap made, from wherever they were recorded.
      perform private.wallet_lock(o.user_id);
      for src in
        select w.order_id, w.for_order, sum(w.cents)::int as cents
        from public.wallet_entries w
        where w.shortfall_id = s.id
        group by w.order_id, w.for_order
        having sum(w.cents) > 0
      loop
        select coalesce(sum(cents), 0) into on_source from public.wallet_entries where user_id = o.user_id and order_id = src.order_id;
        if on_source < src.cents then
          raise exception 'The difference has already been taken out of the wallet, so this can''t change' using errcode = 'PT409';
        end if;
        insert into public.wallet_entries (user_id, order_id, for_order, shortfall_id, kind, cents, note)
        values (o.user_id, src.order_id, src.for_order, s.id, 'reversal', -src.cents, left(format('%s not sent after all', s.alternative_name), 300));
      end loop;
    end if;
  end if;

  if p_choice = 'alternative' then
    insert into public.stock_movements (variant_id, location_id, kind, qty, reference, note, actor)
    values (opt.variant_id, private.online_location(), 'sale', -s.qty, o.number, left('Alternative for ' || line_name, 500), null);
    credit := greatest(0, s.qty * (s.unit_price_cents - opt.unit_cents));
  elsif p_choice = 'refund' then
    refund := s.qty * s.unit_price_cents;
  end if;

  update public.order_shortfalls
  set choice = p_choice, chosen_by = case when staff and o.user_id <> (select auth.uid()) then 'staff' else 'customer' end,
      chosen_at = now(), refund_cents = refund, credit_cents = credit,
      alternative_variant_id = opt.variant_id, alternative_name = opt.name,
      alternative_unit_cents = opt.unit_cents, alternative_image = opt.image,
      resolved_at = case when p_choice = 'wait' then null else now() end
  where id = s.id;

  insert into public.order_events (order_id, kind, status, note, actor)
  values (s.order_id, 'shortfall', 'paid', left(format('%s for %s × %s',
    case p_choice when 'alternative' then 'Alternative chosen (' || opt.name || ')' when 'wait' then 'Waiting for stock' else 'Refund chosen' end,
    s.qty, line_name), 500), (select auth.uid()));
  if credit > 0 then
    perform private.wallet_lock(o.user_id);
    if o.wallet_cents > 0 then
      back := private.wallet_give_back(s.order_id, credit, s.id,
        format('The difference: %s × %s instead of %s', s.qty, opt.name, line_name));
    end if;
    if credit > back then
      insert into public.wallet_entries (user_id, order_id, shortfall_id, kind, cents, note)
      values (o.user_id, s.order_id, s.id, 'credit', credit - back,
        left(format('The difference: %s × %s instead of %s', s.qty, opt.name, line_name), 300));
    end if;
  end if;
  if refund > 0 then
    perform private.shortfall_refund_due(s.order_id, refund, format('%s refund due: %s × %s (not available)', private.rand(refund), s.qty, line_name));
  end if;
  perform private.close_if_nothing_left(s.order_id);
  update public.orders set updated_at = now() where id = s.order_id;
  return jsonb_build_object('choice', p_choice, 'refund_cents', refund, 'credit_cents', credit);
end $$;

-- ─── Notices: money back in the wallet ───────────────────────────────────────────────────────
create or replace function private.notify_wallet() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.kind = 'credit' then
    perform private.notify(new.user_id, 'wallet', format('%s is in your wallet', private.rand(new.cents)),
      left(new.note || '. Use it at checkout, or take it out any time.', 500), '/account/credits', new.order_id, false);
  elsif new.kind = 'return' then
    perform private.notify(new.user_id, 'wallet', format('%s is back in your wallet', private.rand(new.cents)),
      left(new.note || '. Use it at checkout, or take it out any time.', 500), '/account/credits', new.for_order, false);
  elsif new.kind = 'withdrawal' then
    perform private.notify(new.user_id, 'wallet', format('%s is on its way back to you', private.rand(-new.cents)),
      left(new.note || '. It goes back to the card or account you paid with.', 500), '/account/credits', new.order_id, false);
  end if;
  return null;
end $$;
drop trigger wallet_entries_notify on public.wallet_entries;
create trigger wallet_entries_notify after insert on public.wallet_entries
  for each row when (new.kind in ('credit', 'return', 'withdrawal')) execute function private.notify_wallet();

-- ─── Grants ──────────────────────────────────────────────────────────────────────────────────
revoke execute on function private.wallet_to_apply(int, int), private.wallet_spend(uuid, uuid, text, int),
  private.wallet_give_back(uuid, int, bigint, text), private.order_mark_paid(uuid, text)
  from public, anon, authenticated;
revoke execute on function public.order_create(uuid, text, text, text, jsonb, jsonb, jsonb, int, int, boolean)
  from public, anon, authenticated;
grant execute on function public.order_create(uuid, text, text, text, jsonb, jsonb, jsonb, int, int, boolean) to service_role;
revoke execute on function public.order_record_payment(uuid, text, text, int, text) from public, anon, authenticated;
grant execute on function public.order_record_payment(uuid, text, text, int, text) to service_role;
