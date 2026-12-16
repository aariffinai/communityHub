# Ordering Page (Supabase + plain HTML/JS)

A clean, mobile-friendly menu page where the seller uploads food items and buyers browse and order via WhatsApp.

## Files

| File | Purpose |
|---|---|
| `index.html` + `app.js` | Buyer page: menu grouped by category, search, sort, filter, order via WhatsApp |
| `admin.html` + `admin.js` | Seller page: sign in, store name and WhatsApp number, add/edit/delete items with image upload |
| `config.js` | Your Supabase URL and anon key, currency, default country code |
| `common.js`, `styles.css` | Shared helpers and styles |
| `supabase.sql` | Creates tables, security rules and the image storage bucket |

## Setup (about 10 minutes)

1. **Create a project** at https://supabase.com.
2. **Run the schema**: open *SQL Editor* → *New query*, paste all of `supabase.sql`, click *Run*.
3. **Create the seller account**: *Authentication → Users → Add user* (email + password, tick "Auto confirm").
4. **Turn off public sign-ups**: *Authentication → Sign In / Providers* → disable "Allow new users to sign up". This matters: any signed-in user can edit the menu.
5. **Add your keys**: *Project Settings → API*. Copy the Project URL and the `anon` public key into `config.js`. Change `CURRENCY` and `DEFAULT_COUNTRY_CODE` if needed.
6. **Open `admin.html`**, sign in, set your store name and WhatsApp number, then add menu items.
7. **Share `index.html`** with buyers.

## Test locally

Run `python3 -m http.server 8000` in this folder and open http://localhost:8000.

## Host it free

Drag the folder onto Netlify Drop, or use Cloudflare Pages, Vercel or GitHub Pages. No build step is needed.

## How ordering works

The buyer taps an item, picks a quantity, adds an optional note, and taps **Order via WhatsApp**. That opens a chat with the seller's number with the order message pre-filled.

## Ideas for later

- Multi-item cart in one WhatsApp message
- Drag to reorder items and categories
- Multiple sellers / stores
