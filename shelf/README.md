# Setting up Shelf

There are four parts, done in order. Each step is one thing to click or type.

- **Part A:** Supabase, where your entries are stored (about 5 minutes)
- **Part B:** GitHub, which puts the app online (about 5 minutes)
- **Part C:** Your first sign-in and your API key (about 5 minutes)
- **Part D:** Putting Shelf on your iPhone and Mac (about 2 minutes)

---

## Part A: Supabase

Go to **supabase.com**, sign in, and open your project.

### A1. Create the place your entries are stored

1. In the left sidebar, click **SQL Editor**.
2. Click **New query**.
3. On your Mac, open the file `shelf/supabase-setup.sql`, select everything, and copy it.
4. Paste it into the big empty box in Supabase.
5. Click **Run** (bottom right).
6. ✅ You should see **"Success. No rows returned."**

### A2. Turn off sign-ups

Shelf has exactly one account: yours, which you'll create by hand in A3. Turn off sign-ups first, so nobody else can ever make one.

1. In the left sidebar, click **Authentication**.
2. Click **Sign In / Providers**. (It may just be called **Providers**.)
3. Near the top, turn **off** **Allow new users to sign up**.
4. Click **Email** in the list of providers and make sure **Enable Email provider** is **on**. This is what allows email-and-password sign-in.
5. Click **Save**.

> Shelf never sends email, so you can ignore any Supabase message about "custom SMTP" or email templates.

### A3. Create your account

1. Still under **Authentication**, click **Users**.
2. Click **Add user**, then **Create new user**.
3. Type your email and a password. Use a password you'll remember, or save it in your Passwords app.
4. Make sure **Auto Confirm User** is ticked. Without it, the account waits for a confirmation email that never comes.
5. Click **Create user**.
6. ✅ Your email shows up in the Users list.

That's everything in Supabase.

---

## Part B: GitHub

### B1. Make a repository

1. Go to **github.com** and sign in.
2. Click the **+** at the top right, then **New repository**.
3. For **Repository name**, type `shelf`.
4. Choose **Public**. GitHub Pages is free only for public repos. Your entries aren't in the repo (they're in Supabase), so nothing private is exposed.
5. Leave everything else as it is, and click **Create repository**.

### B2. Upload the app

1. On the new, empty repo page, find the blue **Quick setup** box. On the small line of text under the web address, which starts "Get started by creating a new file or…", click the blue link **uploading an existing file**.
2. In Finder, open your `shelf` folder, select **everything inside it** (including the `icons` folder), and drag it onto the GitHub page.
3. Wait until every file shows in the list, then click **Commit changes**.

### B3. Turn on GitHub Pages

1. In your repo, click **Settings** (the tab along the top).
2. In the left sidebar, click **Pages**.
3. Under **Source**, choose **Deploy from a branch**.
4. Under **Branch**, choose **main**, leave the folder as **/ (root)**, and click **Save**.
5. Wait about a minute, then refresh the page.
6. ✅ At the top you'll see **"Your site is live at https://YOUR-NAME.github.io/shelf/"**. That's your Shelf address. Bookmark it.

---

## Part C: First sign-in and your API key

### C1. Sign in

1. Open your Shelf address on your Mac.
2. Type the email and password from A3, then click **Sign in**.
3. ✅ You'll see your empty bookcase.

If Safari or Chrome offers to save the password, say yes. That makes signing in on the iPhone easier too.

**"That email and password don't match":** check for typos. If you've forgotten the password, there's no reset email. In Supabase, open **Authentication → Users**, click your user, and use the option to change the password there if your dashboard has one. If it doesn't, tell me and I'll find another way. **Don't delete the user,** because deleting it also deletes all your entries. Once you're signed in on any device, you can change your password in Shelf under ⚙︎ → **Change password**.

### C2. Add your Anthropic API key

This turns on the smart interview questions, the drafted ratings and tags, and Ask my shelf.

1. Go to **platform.claude.com** and sign in. (This is separate from your claude.ai account. Add billing credits there if it asks.)
2. Click **API keys**, then **Create key**. Name it `Shelf`, then copy the key.
3. *(Recommended)* Under **Billing → Limits**, set a monthly spend limit, for example $10.
4. In Shelf, click **⚙︎** (top right). Paste the key, click **Save key**, then click **Test key**.
5. ✅ You should see **"✓ Key works."** Testing doesn't use any credits.

You'll do step 4 once on each device. The key is stored only in that browser and is sent only to Anthropic.

---

## Part D: Install it

### iPhone
1. Open your Shelf address in **Safari** (not Chrome).
2. Tap the **Share** button (the square with an arrow), then **Add to Home Screen**, then **Add**.
3. Open Shelf from your home screen and sign in once (C1). The home-screen app keeps its own sign-in, separate from Safari.
4. Add your API key in ⚙︎ (C2, step 4).

### Mac
- **Safari:** with Shelf open, choose **File → Add to Dock**.
- **Chrome:** click the install icon at the right end of the address bar.

### Voice tips
- **Questions read aloud** use your device's built-in voices. You can pick one in Shelf's ⚙︎ → *Reading voice*. On iPhone, better voices are under iOS **Settings → Accessibility → Spoken Content → Voices**. Download one marked "Enhanced".
- **Spoken answers (🎙):** on Mac, Safari needs Dictation turned on (System Settings → Keyboard → Dictation). On iPhone, some iOS versions block this inside home-screen apps. If the 🎙 button doesn't work there, turn it off in Shelf's ⚙︎ and tap the mic on your keyboard instead.

---

## Good to know

- **Your old entries:** the claude.ai version had no saved entries, so there's nothing to move.
- **Backups:** ⚙︎ → **Download a backup** saves everything as a file. ⚙︎ → **Import entries…** loads it back in, and skips anything already on your shelf.
- **Signing in:** each device asks for your email and password once, then keeps you signed in.
- **Changing the app later:** after editing any file, change `VERSION` at the top of `sw.js` (for example to `shelf-v2`), then upload the changed files to GitHub again. Installed copies pick up the update the next time they open.

### What's in the folder
| File | What it is |
|---|---|
| `index.html`, `styles.css`, `app.js` | The app itself |
| `config.js` | Your Supabase address and public key (safe to publish) |
| `manifest.webmanifest`, `sw.js`, `icons/` | Lets it install on your home screen and open offline |
| `supabase-setup.sql` | Used once, in step A1 |
