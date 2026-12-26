# Social Media Impact Dashboard

A local dashboard for exploring a survey about social media use and selected life outcomes. It helps answer questions such as how daily use, platform, and late-night use compare across sleep, stress, GPA, mental health, and reported overall impact. These are descriptive comparisons, not causal findings.

![Dashboard overview](docs/screenshots/dashboard.png)

## Key findings

Full dataset results, checked with read-only aggregate queries against `social_media_records`. Sleep duration has no missing values in the groups below, so its valid `n` equals each group size.

- Mean sleep was **7.67 hours** for daily use below 3 hours (**n = 762**) and **4.59 hours** for daily use of 10+ hours (**n = 300**).
- **50.0%** of the 10+ hour group reported a negative overall impact (**150 of n = 300** valid impact responses).
- Mean sleep was **6.43 hours** for late-night users (**Yes; n = 2,644**) and **7.09 hours** for non-late-night users (**No; n = 1,856**).
- Overall impact across **n = 4,500** valid responses: **Beneficial 81.8% (n = 3,681)**, **Neutral 14.5% (n = 654)**, and **Negative 3.7% (n = 165)**.

These are observed group differences and shares, not evidence that social media use caused the outcomes.

## Features

### Dashboard

- KPI cards for records, daily-use mean and median, sleep duration, mental health, stress, GPA, and overall-impact shares.
- Seven multi-select filters. Active choices appear as removable chips and apply to the KPI and charts.
- Fifteen Vega-Lite charts with tooltips, brush/selection interactions where available, responsive sizing, and lazy loading.
- A light theme with warm neutrals, coral accents, and locally bundled Lora typography.

![Dashboard charts](docs/screenshots/dashboard-charts.png)

### Chatbot

- Uses the current dashboard filters and reports the matching record count.
- Offers three recommendation chips at a time from a curated set; **More** rotates the suggestions.
- Builds its prompt from filtered aggregate context, not raw records or student IDs.
- Restricts answers to this dataset, uses the language of the latest question, avoids causal claims, and calls out metric groups with valid `n < 30`.

![Chatbot](docs/screenshots/chatbot.png)

## Technology

- PHP `^8.3` and Laravel `^13.17`
- PostgreSQL
- JavaScript and Vite `^8.0`
- Vega `6.2.0`, Vega-Lite `6.4.1`, and Vega-Embed `7.0.2`
- Marimo and Altair for the upstream notebook and chart authoring; Lora is bundled with `@fontsource-variable/lora`
- Laravel's HTTP client for the optional OpenAI chat provider; a fake provider is available for local use

## Data flow

```text
Marimo notebook + Altair builders
        -> exported Vega-Lite specs and manifest
        -> Laravel API + PostgreSQL aggregates
        -> Dashboard charts and filtered chatbot context
```

The Laravel project keeps the copied manifest and chart specs under `resources/social-media/`. PostgreSQL stores survey rows in `social_media_records`; the chatbot receives aggregate summaries for the selected filters.

## Dataset

The cleaned CSV is supplied separately and is not stored in this repository. Import it from a local path with `social:import`.

- Dataset source URL: [**Impact of Social Media on Life**](https://www.kaggle.com/datasets/harishyadav0506/impact-of-social-media-on-life)
- Dataset license: **CC0: Public Domain**

## Local setup (Windows PowerShell)

Prerequisites: PHP `^8.3` with the PostgreSQL PDO driver, Composer, Node.js/npm, and a local PostgreSQL server.

1. Install project dependencies and create a local environment file if one does not exist:

   ```powershell
   composer install
   npm install
   if (-not (Test-Path .env)) { Copy-Item .env.example .env }
   ```

2. Create a PostgreSQL database in pgAdmin. In `.env`, configure `DB_CONNECTION`, `DB_HOST`, `DB_PORT`, `DB_DATABASE`, `DB_USERNAME`, and `DB_PASSWORD` for that database. Set `DB_CONNECTION` to `pgsql` and `DB_PORT` to `5432` for a standard local PostgreSQL setup.

3. Generate the app key and create the tables:

   ```powershell
   php artisan key:generate
   php artisan migrate
   ```

4. Import a cleaned CSV from outside the repository:

   ```powershell
   php artisan social:import "C:\path\to\Social_media_impact_on_life_clean.csv"
   ```

   This command replaces the existing rows in `social_media_records` before importing. Use it only when that replacement is intended. Do not add the CSV to this repository.

5. Build the frontend and start the local server:

   ```powershell
   npm run build
   php artisan serve --host=127.0.0.1 --port=8000
   ```

   Open `http://127.0.0.1:8000/dashboard` or `http://127.0.0.1:8000/chatbot`.

## Environment variables

Set the database and chat variables you need in `.env`; refer to `.env.example` for all other Laravel settings. Keep secret values local and never commit `.env`.

- **Database:** `DB_CONNECTION`, `DB_HOST`, `DB_PORT`, `DB_DATABASE`, `DB_USERNAME`, and `DB_PASSWORD`.
- **Chat:** `CHAT_PROVIDER` (`fake` or `openai`) and `CHAT_MODEL`. `CHAT_MAX_OUTPUT_TOKENS` is optional (default `1500`). Set `SOCIAL_OPENAI_API_KEY` only when using the OpenAI provider. The fake provider is the default and needs no API key.

## Verification

```powershell
npm run build
php artisan chat:verify-context
```

`chat:verify-context` checks chatbot aggregate means and valid counts against read-only database aggregates.

### Optional developer check

`social:verify` needs a Marimo `export` directory that is not included in this repository. It compares the 15 chart endpoints across the two export conditions and checks empty-filter responses. Point it to a local export directory, for example:

```powershell
php artisan social:verify --export-path="C:\projects\social-media-impact\export"
```

## Limitations

- The survey is observational. It cannot establish cause and effect.
- Group results with a metric's valid `n < 30` need caution; the chatbot is instructed to identify those groups.
- AI answers can be wrong and should be checked against the dashboard and source data.
- There is no login or access control. Run this project locally and do not expose it as a public service.
