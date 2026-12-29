# Temporary howto: create and pay for a mailbox (web)

This is a temporary help page for the USA map mailbox flow. The same steps
appear in the Mailboxes tab under "How to create and pay for a mailbox".

1. Start the relay and open the web app:

   ```bash
   npx vite build
   PORT=4173 node server/index.js
   ```

   Then open http://127.0.0.1:4173/#usa, open the USA map, and press
   **Use my location** near a tile.

2. Open the **Mailboxes** tab in the map panel. If the tile is not known yet,
   the panel asks for location first.

3. **Keys.** Your browser creates one ECDH P-256 mailbox key pair (public key,
   private key, renewal secret) and keeps it in this browser.
   - Press **Download keys** to save `foodienod-mailbox-key.json`. Keep this
     file private: it opens your mailbox messages and renews the mailbox.
   - Press **Upload key file** to load a saved key file on another browser.
   - Or paste your own 65-byte base64 public key and press **Use public key**.
     This browser then has no private key, so it can create the mailbox and
     pay, but messages open only where you keep the matching private key.
   - The relay stores only the public key and a hash of the renewal secret. It
     never sees the private key or message plaintext.

4. **Pay.** Every wallet starts at $0. A mailbox costs $0.001 for 30 days, so
   you must add funds first.
   - **Demo mode** (no payment keys in `.env`): the **Add $5.00** button credits
     play money at once and the wallet text says "Demo mode — no real charge".
     No real money moves.
   - **Circle USDC** (`CIRCLE_API_KEY` in `.env`): the **Add $5.00** button
     creates a Circle payment intent and opens `/pay/circle/<id>`. Send the
     exact USDC amount on the shown chain (default BASE) to the one-time
     address, then wait for the page to show **Payment confirmed**. The wallet
     is credited once, only after Circle confirms the full amount.
   - **Stripe** (`STRIPE_SECRET_KEY` in `.env`): the Add button opens Stripe
     Checkout and credits the wallet after the payment is confirmed.

   To use a real test account, create a Stripe account in test mode (Dashboard
   → Developers → API keys) or a Circle sandbox account and put the key in
   `.env`:

   ```bash
   CIRCLE_API_KEY=TEST_API_KEY:...
   CIRCLE_CHAIN=BASE
   USA_PUBLIC_URL=http://127.0.0.1:4173
   ```

   Restart the relay after editing `.env`.

5. **Create.** Type a mailbox name and press **Create & pay $0.001**. The name
   must be unique on the tile (case-insensitive). The relay charges $0.001
   from your wallet and opens the mailbox for 30 days. With $0 in the wallet
   the relay refuses and says to add funds.

6. **Renew.** Open your mailbox (the one that shows **Yours**) and press
   **Renew — $0.001**. Renewal adds 30 days and charges the wallet again.

7. **Messages.** Anyone within 150 m of the tile center can leave an encrypted
   text, image, or video. The sender encrypts with the mailbox public key; the
   owner opens messages in the browser or device that holds the matching
   private key.
