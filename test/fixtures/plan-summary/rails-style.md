# shop-41-order-notes: plan

## TL;DR

- Adds the `notes` column in `db/migrate/20260101_add_notes.rb` and shows it in `app/views/orders/show.html.erb`.
- `app/models/order.rb` gets a length validation; the serializer in `app/serializers/order_serializer.rb` stays unchanged.
- Tested by `test/models/order_test.rb`; the risk is a long backfill on the orders table.

**Goal:** staff can leave a note on an order.

**Spec:** `project/tickets/shop-41-order-notes/spec.md`

## Task 1: migration and model

Files: `db/migrate/20260101_add_notes.rb`, `app/models/order.rb`, `test/models/order_test.rb`

## Task 2: view

Files: `app/views/orders/show.html.erb`
