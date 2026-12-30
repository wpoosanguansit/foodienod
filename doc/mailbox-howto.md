# Temporary howto: create and pay for a mailbox (web)

This is a temporary help page for the USA map mailbox flow. The same steps
appear in the Mailboxes tab under "How to create and pay for a mailbox".

1. Start the relay and open the web app. To take real card payments, first
   create `.env` from `.env.example` and set `STRIPE_SECRET_KEY` (from
   https://dashboard.stripe.com/apikeys; a `sk_test_...` key charges test
   cards only) and `USA_PUBLIC_URL=http://127.0.0.1:4173`:

   ```bash
   npx vite build
   printf 'STRIPE_SECRET_KEY=sk_test_...\nUSA_PUBLIC_URL=http://127.0.0.1:4173\n' > .env
   PORT=4173 node server/index.js
   ```

   Then open http://127.0.0.1:4173/#usa, open the USA map, and press
   **Use my location** near a tile.

   With no payment keys the relay refuses top-ups and shows no Add buttons.
   For local play money only, start with `USA_PAYMENT_PROVIDER=demo` instead;
   the wallet then says "Demo mode — no real charge".

2. Open the **Mailboxes** tab in the map panel. If the tile is not known yet,
   the panel asks for location first.

3. **Keys.** Your browser creates one ECDH P-256 mailbox key pair (public key,
   private key, renewal secret) and keeps it in this browser.
   - Press **Save key to Apple Passwords / Google Password Manager** to offer
     the key to your browser's password manager. If the browser does not
     support this, the key file downloads instead.
   - Press **Download keys** to save `foodienod-mailbox-key.json`. Keep this
     file private: it opens your mailbox messages and renews the mailbox.
   - Press **Upload key file** to load a saved key file on another browser.
   - Or paste your own 65-byte base64 public key and press **Use public key**.
     This browser then has no private key, so it can create the mailbox and
     pay, but messages open only where you keep the matching private key.
   - On Android the Mailboxes tab has **Save key to Google Password Manager**.
     On iOS it has **Save key to Apple Passwords** (iCloud Keychain).
   - The relay stores only the public key and a hash of the renewal secret. It
     never sees the private key or message plaintext.

4. **Pay.** Every wallet starts at $0. A mailbox costs **$0.01** for 30 days,
   so you must add funds first.
   - The **Pay for your mailbox · $0.01 / 30 days** box sits right above
     **Create & pay $0.01** and shows your wallet balance and the Add buttons.
   - **No payment keys:** no Add buttons appear. The box says "Real payment is
     not active" and a top-up request is refused. No money is added.
   - **Stripe card** (`STRIPE_SECRET_KEY` in `.env`): the **Add $5.00** button
     opens Stripe Checkout. Pay with a card there. Stripe sends the buyer back
     to `/?usa_paid=<session id>#usa`; the relay checks the session with Stripe
     server-side and credits the wallet once, only when Stripe says it is paid.
     In test mode use card `4242 4242 4242 4242`, any future date, and any CVC.
     To credit from server webhooks too, set `STRIPE_WEBHOOK_SECRET` and point
     a Stripe webhook at `/api/usa/payments/webhook` (not needed for the return
     flow on localhost).
   - **Circle USDC** (`CIRCLE_API_KEY` in `.env`): the **Add $5.00** button
     creates a Circle payment intent and opens `/pay/circle/<id>`. Send the
     exact USDC amount on the shown chain (default BASE) to the one-time
     address, then wait for the page to show **Payment confirmed**. The wallet
     is credited once, only after Circle confirms the full amount.
   - **Demo mode** (only when you start with `USA_PAYMENT_PROVIDER=demo`): the
     **Add $5.00** button credits play money at once and the wallet text says
     "Demo mode — no real charge". No real money moves.

   To use a Stripe test account, sign in at https://dashboard.stripe.com/apikeys
   with test mode on, copy the secret key (`sk_test_...`), and put it in `.env`:

   ```bash
   STRIPE_SECRET_KEY=sk_test_...
   USA_PUBLIC_URL=http://127.0.0.1:4173
   ```

   For Circle instead, use a Circle sandbox key:

   ```bash
   CIRCLE_API_KEY=TEST_API_KEY:...
   CIRCLE_CHAIN=BASE
   USA_PUBLIC_URL=http://127.0.0.1:4173
   ```

   Restart the relay after editing `.env`.

5. **Create.** Type a mailbox name and press **Create & pay $0.01**. The name
   must be unique on the tile (case-insensitive). The relay charges $0.01
   from your wallet and opens the mailbox for 30 days. With $0 in the wallet
   the relay refuses and tells you to press an Add button.

6. **Renew.** Open your mailbox (the one that shows **Yours**). The same
   payment box and Add buttons sit above **Renew — $0.01**. Renewal adds 30
   days and charges the wallet again.

7. **Messages.** Anyone within 150 m of the tile center can leave an encrypted
   text, image, or video. The sender encrypts with the mailbox public key; the
   owner opens messages in the browser or device that holds the matching
   private key.
