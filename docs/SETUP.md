# Setting up OrthoPortfolio

Three parts: put the app online, put it on your phone, switch on the Google Drive backup. A laptop is easiest for parts 1 and 3.

## 1. Put the app online with GitHub Pages

1. Sign in at github.com. Press **+ → New repository**, name it `orthoportfolio`, choose **Public**, and press **Create repository**. (GitHub's free plan needs a public repository for Pages. Only the app's code is there. Your records never go to GitHub.)
2. Unzip **OrthoPortfolio website.zip** on your computer.
3. In the new repository choose **uploading an existing file**. Drag in everything *inside* the unzipped folder, including the `assets` folder, and press **Commit changes**.
4. Open **Settings → Pages**. Under **Branch** choose `main` and `/ (root)`, and press **Save**.
5. After a minute or two the app is at `https://YOUR-NAME.github.io/orthoportfolio/`.

Keep using that same address. A browser stores records per address, so a new address starts empty until you connect Drive or restore a backup.

**Updating later:** upload the files of the new version over the old ones. The app offers "Update" the next time it is opened. Records stay.

**Never upload a backup file to this repository.** It is public.

## 2. Put it on your phone

Do this *before* connecting Drive on that phone.

- **iPhone / iPad:** open the address in Safari, press Share, then **Add to Home Screen**. Open it from the icon from then on. The Safari tab and the icon keep separate records.
- **Android:** open it in Chrome, then menu **⋮ → Add to Home screen → Install**.

## 3. Switch on the Google Drive backup

In the app: **Backup → Connect Google Drive**. It shows these steps with a copy button.

1. **Copy the script.** Your secret key is already inside it.
2. Open a new project at script.google.com, delete what is there, paste, and press Save.
3. **Deploy → New deployment →** cog **→ Web app**. Execute as **Me**. Who has access **Anyone**. Press Deploy, then authorise. Google warns that it hasn't checked the app, because you just made it: **Advanced → Go to … (unsafe) → Allow**.
4. Paste the Web app address into the app and press **Connect**.

Check it worked: open Google Drive and find the folder **OrthoPortfolio backups**. It should hold a file made a moment ago.

**Another device:** on the connected one, **Backup → Add another device**. Scan the QR code or copy the connection code. Treat that code like a password.

If "Anyone" is not offered, the account belongs to a hospital or university that blocks it. Use a personal Google account.

## If something goes wrong

| You see | Do this |
|---|---|
| "Google answered with a web page…" | In Apps Script: **Deploy → Manage deployments → edit**, set access to **Anyone** |
| "The script has a different key" | Copy the script from the app again, paste it over the old one, then **Manage deployments → edit → New version** |
| The phone was lost or reset | On the new one: **Backup → Connect Google Drive → I have a connection code**. Use a code from another device, or press **My other device is gone** and follow the three steps. Do not make a new script: it would start a new, empty folder |
| Something was changed or deleted by mistake | Trash first, then **Backup → Earlier versions → Go back** |
