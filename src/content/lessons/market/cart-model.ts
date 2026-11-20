import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const cartModel: LessonSource = {
  id: 'mk-cart-model',
  title: 'Carts and orders: modelling a purchase, snapshots and the order lifecycle',
  level: 'Intermediate',
  summary:
    'Design the tables for a cart and an order, decide what a cart is allowed to remember and what an order must freeze, and enforce the status table from phase 0 in the database, so that money-related data is correct before any concurrency enters the picture.',
  objectives: [
    'Model a cart as mutable intent and an order as an immutable record of an agreement',
    'Snapshot name and price into order lines and explain why there is no foreign key to the product',
    'Enforce the order status set with a CHECK and the legal moves in one function',
    'Keep module ownership: orders changes stock, and no other module touches it',
  ],
  sections: [
    {
      heading: 'A cart is a wish, an order is a promise',
      paragraphs: [
        'It is tempting to treat a cart and an order as the same thing in two states, and many first designs store both in one table with a flag. They are different kinds of object, and treating them differently removes a family of bugs. A **cart** is the buyer\'s current **intent**. It is private, it changes constantly, it can be abandoned at no cost, and it must always show the **current** price and availability, because the buyer is still deciding. An **order** is a **record of an agreement**: this person agreed to pay this amount for these items under these terms. It must never change after the fact, except through a defined lifecycle, because it is the thing you will refund, ship, audit and show to a tax authority.',
        'That difference drives the schema. The cart is two columns and a quantity: `cart_items (user_id, product_id, qty)` with a primary key on the first two, so a product can appear once per buyer and "add again" becomes an update of the quantity, done with `INSERT ... ON CONFLICT DO UPDATE`. A `CHECK (qty BETWEEN 1 AND 99)` bounds the value, and the foreign keys with `ON DELETE CASCADE` mean a deleted product disappears from carts on its own. Notice what the cart does **not** store: a price. When you show the cart you join to the product and show whatever it costs **now**.',
        'The order is the opposite. It has its own id, the buyer, a status, a total and a currency, and a set of lines in `order_items`. The total is stored (not recomputed) because it is part of the agreement. The design rule: **mutable things reference, immutable things copy**. A cart refers to the product because it wants to follow it. An order line **copies** the product\'s name and unit price at the moment of purchase.',
      ],
    },
    {
      heading: 'Snapshots: why an order line has no foreign key',
      paragraphs: [
        'Suppose an order line stored only `product_id` and showed the product\'s current name and price. A seller raises a price from 100 to 150, and every past order silently changes its total. A seller deletes a product and an old order has a hole in it. A seller renames "Standing desk" to "Desk (new model)" and a buyer\'s receipt no longer matches what they bought. These are not edge cases; they are the first things that go wrong in a real shop.',
        'So the order line **snapshots** the facts: `name`, `unit_price_cents`, `qty`, plus `seller_id` so you know whose product it was. And it deliberately has **no foreign key** to `products`, so deleting or changing a product can never break an order. You keep `product_id` only as a plain column, a pointer for analytics ("how many of this product did we sell?") that is allowed to point at nothing. Our test proves it: after an order is placed, the seller changes the price to 999.99, and reading the order still shows the original price and total.',
        'Money details matter here too. Store `unit_price_cents` as a `bigint` of the smallest unit and the line total is `unit_price_cents * qty`, computed in integers. Store the **currency** on the order, even though today everything is dollars, because adding a second currency to a column that never had one is a painful migration. Never compute money with floating point, and never trust a total sent by the client; compute it on the server from the snapshot lines.',
      ],
      code: [
        {
          lang: 'sql',
          file: 'internal/db/migrations/006_orders.sql',
          code: `CREATE TABLE cart_items (
    user_id    uuid    NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    product_id uuid    NOT NULL REFERENCES products (id) ON DELETE CASCADE,
    qty        integer NOT NULL CHECK (qty BETWEEN 1 AND 99),
    PRIMARY KEY (user_id, product_id)
);

CREATE TABLE orders (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    buyer_id    uuid NOT NULL REFERENCES users (id),
    status      text NOT NULL DEFAULT 'pending'
                CHECK (status IN ('pending', 'paid', 'shipped', 'cancelled', 'refunded')),
    total_cents bigint NOT NULL CHECK (total_cents >= 0),
    currency    char(3) NOT NULL DEFAULT 'USD',
    created_at  timestamptz NOT NULL DEFAULT now(),
    updated_at  timestamptz NOT NULL DEFAULT now()
);

-- A line is a SNAPSHOT, with no foreign key to products.
CREATE TABLE order_items (
    order_id         uuid    NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
    product_id       uuid    NOT NULL,
    seller_id        uuid    NOT NULL,
    name             text    NOT NULL,
    unit_price_cents bigint  NOT NULL CHECK (unit_price_cents >= 0),
    qty              integer NOT NULL CHECK (qty > 0),
    PRIMARY KEY (order_id, product_id)
);`,
        },
      ],
      walkthrough: {
        title: 'The life of one purchase through the data',
        steps: [
          'The buyer adds a desk and a lamp. Two `cart_items` rows exist, holding only the buyer, product ids and quantities. Prices shown come from a join with `products`, so they are always current.',
          'The seller drops the desk\'s price from 100.00 to 90.00. The cart immediately shows 90.00, because it never stored a price.',
          'The buyer checks out. In one transaction the server reads current prices, writes an `orders` row with the computed total, and writes `order_items` rows that **copy** each name and unit price.',
          'The seller later raises the price again. The order is unaffected: its lines carry the price that the buyer agreed to pay.',
          'Months later the seller deletes the desk. The `order_items` row remains, because it has no foreign key, and the receipt still reads "Desk, 90.00".',
        ],
      },
    },
    {
      heading: 'The lifecycle, in the database and in one function',
      paragraphs: [
        'The status table from phase 0 now lives in two places on purpose. In SQL, `CHECK (status IN (...))` makes it impossible to store a status that does not exist, whatever code writes it. In Go, the `Move(from, to)` function holds the **allowed transitions** as a map: `pending` can go to `paid` or `cancelled`, `paid` to `shipped` or `refunded`, `shipped` to `refunded`, and nothing leaves `cancelled` or `refunded`. The database guards the **set** of values; the function guards the **moves between them**. SQL can express moves too, with triggers, but a small tested function is easier to read and change.',
        'Every status change goes through one method, `Transition(ctx, id, from, to)`. It first asks `Move` whether the move is legal (an illegal one is refused before touching the database), then runs `UPDATE orders SET status = $to WHERE id = $1 AND status = $from`. The `AND status = $from` makes the update a **compare-and-swap**: it succeeds only if the order is still in the status the caller saw. The next two lessons use exactly this to stop two payment confirmations from both shipping an order.',
        'Last, remember **ownership**. The orders module is the only code that writes `products.stock`; it does so inside the checkout transaction. The catalog module owns the product row for everything else (name, price), and the `Update` method it exposes for sellers takes a stock value too. In a real system you would split these (a seller sets a *target* stock, while orders adjust a *reserved* amount), or route all stock changes through one function with a reason. For now, notice that **stock is a number with a rule** (never negative), and rules like that belong in exactly one module.',
      ],
      callout: {
        tone: 'warn',
        title: 'Do not recompute an order from the product table',
        body: 'Anything that needs an order\'s total, line prices or names must read them from the order rows, never from a join to the current product. A refund calculated from today\'s price instead of the price paid is a real accounting bug that is surprisingly common.',
      },
    },
  ],
  takeaways: [
    'A cart is mutable intent that always shows current prices; an order is an immutable record of an agreement.',
    'Mutable things reference, immutable things copy: order lines snapshot name and unit price and carry no foreign key to products.',
    'Store money as integer cents plus a currency, compute totals on the server from the snapshot, and never trust a client total.',
    'Enforce the status set with CHECK and the legal moves with one tested Move function, and apply them through a compare-and-swap Transition.',
    'Give each rule one owner: the orders module is the only writer of stock during a purchase.',
  ],
  recall: [
    {
      prompt: 'Why does a cart not store prices but an order line does?',
      answer: 'A cart is intent and must show current prices. An order records an agreement, so it must freeze the price the buyer accepted, whatever the seller does later.',
    },
    {
      prompt: 'Why is there no foreign key from order_items to products?',
      answer: 'So deleting or changing a product can never break or alter a past order. The product_id stays as a plain pointer for analytics.',
    },
    {
      prompt: 'What does the WHERE status = $from in Transition achieve?',
      answer: 'It makes the update a compare-and-swap: it only succeeds if the order is still in the status the caller saw, so two concurrent changes cannot both win.',
    },
    {
      prompt: 'What is the division of labour between the CHECK constraint and the Move function?',
      answer: 'The CHECK guarantees only valid status values can be stored; Move guards which transitions between them are legal.',
    },
  ],
  exercises: [
    {
      title: 'Cancel an order and put the stock back',
      prompt:
        'Write `Cancel(ctx, orderID, buyerID)` that, **in one transaction**, moves a `pending` order to `cancelled` (compare-and-swap on the status) and adds each line\'s quantity back to its product\'s stock. A product that was deleted must not fail the cancel. Test: cancel restores stock exactly once even if called twice concurrently, and cancelling a `paid` order is refused.',
      hints: [
        'Run `UPDATE orders SET status = \'cancelled\' ... WHERE id = $1 AND buyer_id = $2 AND status = \'pending\'` first; if no row changes, return a conflict and stop.',
        'Restore stock with `UPDATE products p SET stock = p.stock + i.qty FROM order_items i WHERE i.order_id = $1 AND p.id = i.product_id`; deleted products simply do not join.',
        'Two concurrent cancels race on the first statement; only one sees `pending`, so only one restores stock.',
      ],
      solution: [
        {
          lang: 'go',
          file: 'internal/orders/cancel.go',
          code: `func (s Store) Cancel(ctx context.Context, orderID, buyerID string) error {
	return s.inTx(ctx, pgx.TxOptions{}, func(tx pgx.Tx) error {
		tag, err := tx.Exec(ctx,
			\`UPDATE orders SET status = 'cancelled', updated_at = now()
			  WHERE id = $1 AND buyer_id = $2 AND status = 'pending'\`, orderID, buyerID)
		if err != nil {
			return err
		}
		if tag.RowsAffected() == 0 {
			return ErrConflict // not yours, not found, or no longer pending
		}
		// Only reached by the single caller that won the compare-and-swap above.
		_, err = tx.Exec(ctx,
			\`UPDATE products p SET stock = p.stock + i.qty, updated_at = now()
			   FROM order_items i
			  WHERE i.order_id = $1 AND p.id = i.product_id\`, orderID)
		return err
	})
}`,
        },
      ],
      explanation:
        'The status change and the stock restore commit together or not at all, and the compare-and-swap decides a single winner among concurrent callers. The join silently skips deleted products, because an order may outlive them.',
    },
  ],
  lab: {
    module: 'market',
    goal: 'Cart and order tables in your marketplace with the constraints above, cart endpoints with current prices, and tests that prove the order keeps its price after the seller changes it and survives the product being deleted.',
    minutes: 80,
    steps: [
      'Write migration `006_orders.sql` with `cart_items`, `orders` and `order_items`, and the cart methods `SetItem`, `RemoveItem` and `Cart` using `ON CONFLICT DO UPDATE`.',
      'Add `Move` and `Transition` with a table-driven test of legal and illegal moves and a concurrent test where 20 callers race to mark one order paid and exactly one wins.',
      'Write the snapshot tests: change the price after the order, delete the product, and show the order unchanged both times.',
      'Add `Cancel` from the exercise with the concurrent double-cancel test.',
    ],
  },
  quiz: [
    q(
      undefined,
      'Which price should the cart page show a buyer?',
      [
        'The current price from the product table, joined on read',
        'The price that was stored when the item was first added',
        'The average price over the last thirty days for the item',
        'The price the seller entered when the product was created',
      ],
      0,
      'A cart is intent, so it follows the product. The price is frozen only when the order is placed.',
    ),
    q(
      undefined,
      'A seller deletes a product that appears in a last month\'s order. What should happen to that order?',
      [
        'The order lines for the product are deleted by cascade',
        'The order is marked cancelled and the buyer is refunded',
        'The order stays complete because its lines are snapshots',
        'The order shows a blank name until an admin repairs it',
      ],
      2,
      'Order lines copy the facts and have no foreign key to the product, so a deleted product cannot damage an order.',
    ),
    q(
      undefined,
      'Why is the order total stored instead of being recomputed from the lines every time?',
      [
        'Summing the lines would be too slow for a few items',
        'SQL cannot add integer values from several rows reliably',
        'The total is part of the agreement and must stay fixed',
        'A stored total uses less memory than the line rows do',
      ],
      2,
      'The total records what the buyer agreed to. It should never depend on a recomputation that code changes could alter.',
    ),
    q(
      'Spot the bug',
      'What is wrong with this refund calculation?',
      [
        'It reads prices from products, which may have changed since',
        'It uses integer arithmetic where decimals would be needed',
        'It loops over the order lines instead of using a single query',
        'It forgets to check that the order belongs to the buyer here',
      ],
      0,
      'A refund must use the price paid, which is in the order line snapshot. The product table holds today\'s price.',
      `rows, _ := db.Query(\`SELECT p.price_cents, i.qty
   FROM order_items i JOIN products p ON p.id = i.product_id
  WHERE i.order_id = $1\`, orderID)
var refund int64
for rows.Next() {
	var price int64
	var qty int
	rows.Scan(&price, &qty)
	refund += price * int64(qty)
}`,
    ),
    q(
      undefined,
      'Twenty callers run UPDATE orders SET status = \'paid\' WHERE id = $1 AND status = \'pending\' at once. How many change the row?',
      ['Exactly one', 'All twenty', 'None of them', 'Ten at random'],
      0,
      'The first to commit changes the status; the others no longer match the WHERE clause. This is a compare-and-swap.',
    ),
    q(
      undefined,
      'Why store a currency on the order even when the shop only uses dollars?',
      [
        'PostgreSQL requires a currency column on any money table',
        'Adding it later to existing rows is a painful migration',
        'It makes the total column smaller and faster to sum up',
        'Buyers cannot see prices without a currency code in the row',
      ],
      1,
      'A column that never existed has to be back-filled and trusted later; recording it from the start is nearly free.',
    ),
  ],
};
