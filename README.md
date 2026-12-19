# Pathoz Laboratory Information System

The application entry point is now a Flask server backed by PostgreSQL. The previous React/Firebase source files remain in `src/` during the migration, but they are not served by Flask.

## Run locally (Windows PowerShell)

1. Copy `.env.example` to `.env` and set a rotated PostgreSQL connection string, a unique Flask secret, and the initial consultant account credentials. Do not commit `.env` or paste secrets into chat. URL-encode special characters in the database username or password.
2. Install dependencies:

   ```powershell
   python -m pip install -r requirements.txt
   ```

3. For an existing PostgreSQL database, validate its current tables and add the Flask authentication table:

   ```powershell
   python .\migrate_postgres_for_flask.py
   ```

   The migration only creates `staff_auth` if it is missing. It validates the existing Flask tables and stops without changing them if required columns are absent.

4. Initialize the Flask app and provision the initial consultant:

   ```powershell
   python -m flask --app app init-db
   ```

5. Start the server:

   ```powershell
   python -m flask --app app run
   ```

   Open `http://127.0.0.1:5000`.

## Current Flask screens

The Flask interface includes sign-in and technician-default registration, overview, patient registration/search, lab order registration and status tracking, JSON report result entry, verification, report archive, dispatch logging, audit log, and consultant staff-role management.

New local-password accounts do not import Firebase credentials. Public registrations are assigned the technician role; only a consultant can change roles. Histopathology sign-off requires two different consultant accounts.

Report results and workflow details are currently entered as JSON in the order detail screen. The specialized React workbenches, print/barcode flows, and other Firebase-specific UI have not yet been recreated; they remain in the legacy `src/` tree.

For production, set `FLASK_COOKIE_SECURE=true`, use HTTPS, use a unique secret and database credential, and do not expose the Flask development server directly to the internet.
