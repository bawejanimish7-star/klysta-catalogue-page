# Klysta catalogue page

This page lists every catalogue PDF in our Google Drive folder and updates itself. It checks Drive about every 30 minutes. You never need to edit anything here.

## Everyday jobs, all done in Google Drive

| I want to | Do this in Drive |
|---|---|
| **Add** a catalogue | Put the PDF in the folder for its product group. |
| **Rename** it on the page | Rename the file. The page shows your new name. |
| **Replace** it with a newer version | Right-click the file, choose **File information**, then **Manage versions**, then **Upload new version**. Links you already sent to clients keep working. |
| **Move** it to another group | Move the file to that group's folder. |
| **Hide** it from the page | Put `_` at the start of its name, such as `_Old louvers.pdf`. This also works for a whole folder. |
| **Remove** it | Delete the file, or move it out of the folder. Old links stop working if you delete it. |

A new folder becomes a new section at the bottom of the page, using the folder's name.

**Hidden does not mean private.** Anyone with the Drive folder link can still open a hidden file. Keep anything confidential, such as price lists, outside this folder.

## Update the page right now

1. Open this repository on GitHub and click **Actions** at the top.
2. Click **Update catalogue page** on the left.
3. Click **Run workflow** on the right, then the green **Run workflow** button.
4. Wait for the green tick, usually a few minutes. Then refresh the page.

## If GitHub emails you that a run failed

The page stays online as it was, so clients are not affected.

1. **Wait an hour.** Google sometimes has short problems, and the next check usually works.
2. **If the emails continue,** click the link in the email, click the failed step and read the red line:
   - *"catalogues have vanished from Drive"*: more than half disappeared at once. If that was a mistake, restore them from Drive's Bin. If you meant it, update by hand as above and tick **Allow a big removal**.
   - *"returned no catalogues"*: check the Drive folder is still shared as **Anyone with the link: Viewer**.
   - *"did not answer properly (400)"* or *"(403)"*: the Google key may have been deleted or changed.
   - *"The GitHub secret … is missing"*: add it again under **Settings**, **Secrets and variables**, **Actions**.
3. **Still stuck?** Open this folder in Claude Code and paste in the red line.

A catalogue with a plain red cover still works. Its first page could not be turned into a picture. Uploading a new version makes the page try again.

## For whoever maintains this

- `src/update.mjs` reads Drive, makes covers with `pdftoppm` and builds `site/`. `.github/workflows/update.yml` runs it and publishes to GitHub Pages.
- `config.json` holds section order, folder fingerprints (SHA-256 of the folder ID) and clean titles. `data/` remembers covers, and is written by the workflow.
- Secrets: `DRIVE_API_KEY`, `ROOT_FOLDER_ID`, `EXCLUDE_IDS` (file IDs or exact file names, separated by commas).
- GitHub pauses schedules after 60 quiet days, so the workflow saves a small date change if nothing has happened for 40 days.
- `npm ci && npm test` runs the tests against a pretend Drive.
