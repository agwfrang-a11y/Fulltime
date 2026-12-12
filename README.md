# Fulltime

Andrew's personal sports, news and weather app. A plain web app (no build step) that works on iPhone from the home screen.

- **Home**: shortcuts row, live score strip, lead story, headlines, clips, top news.
- **Scores**: any day from 3 days ago to a week ahead, filter by league, US TV channels from ESPN.
- **News**: BBC News and Guardian headlines, refreshed every 30 minutes by `.github/workflows/news.yml`.
- **Weather**: Open-Meteo forecast for the phone's location, or a searched town.
- **Edit**: reorder, remove or add leagues (more are listed in `LEAGUES` at the top of `app.js`).

Data: ESPN's public site API (scores, headlines, clips) and Open-Meteo are fetched straight from the phone. BBC and Guardian feeds don't allow that, so the GitHub Action fetches them into `news.json`.

## Put it online (GitHub Pages)
1. Create a repository and upload these files.
2. Settings > Pages > Deploy from branch > `main` / root.
3. Actions tab > "Refresh news" > Run workflow (first run creates `news.json`).
4. On iPhone, open the Pages link in Safari > Share > Add to Home Screen.
