-- Fulfilment: the real tracking steps, and the one way staff move an order along.
--
-- Steps match what shoppers see:
--   courier: paid → packed → shipped → out_for_delivery → delivered
--   collect: paid → packed → ready → collected
-- Staff can only move an order to its next step, never skip or go back. Every change is appended
-- to order_events (what shoppers see as history) and to the audit log (who did it).
-- ('packing' and 'completed' from the first version are no longer used.)

alter type public.order_status add value if not exists 'packed';
alter type public.order_status add value if not exists 'shipped';
alter type public.order_status add value if not exists 'delivered';
alter type public.order_status add value if not exists 'collected';
