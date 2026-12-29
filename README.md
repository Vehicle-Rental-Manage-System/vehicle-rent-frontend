# vehicle-rent-frontend
Frontend for Vehicle Rental (HTML, CSS, JavaScript)

## Staff dashboard

Opening `index.html` redirects visitors to the staff and manager login. The staff workspace is a demo: its sample bookings, vehicle statuses, damage reports, profiles, and return payment reports are stored in browser `localStorage`; return photo files are stored in browser `IndexedDB`. It does not provide real authentication or a production database.
Saving a staff profile also updates that local demo account and the manager's staff list in the same browser.
The staff and manager vehicle-status tables hide vehicles currently marked Rented; their rental and vehicle data remain in the demo.

## Manager dashboard

Open `pages/manager/dashboard.html` through a local web server to try the local demo workspace. It shows clearly labeled sample overview, analytics, vehicle, reservation, payment, staff, customer, pricing, and profile data. Demo changes are saved in this browser's `localStorage`. You can change a vehicle or reservation status, add vehicles, edit the manager profile and photo, and add staff accounts. These records are not live business data and will not appear in another browser or device.

Use the Login page's manager demo account (`manager.demo@ridewise.test` / `ManagerDemo2026!`) to open the manager dashboard locally. From Staff Management, create a staff account with an email and password; that account can then sign in at the Login page on the same browser and will open the staff dashboard. Staff account password verifiers are salted and hashed in the browser, not stored as plain text. This is still a local-only demo, not secure authentication: dashboards are not access-controlled, browser storage is user-editable, and no accounts are sent to a server. Do not use real credentials, personal data, or deploy these demo accounts in production.

## Frontend-only demo

This repository has no server, database, live API, real authentication, or payment integration. Staff and manager demo sign-in is available on localhost only.

Vehicles, rentals, staff, manager, and customer data are demo data handled in JavaScript and browser `localStorage`. Manager and staff demo accounts are simulated in the browser. Google sign-in and customer login are not available.

Staff can create a rental at pickup by entering the customer's name, phone, identity-card number, pickup/return dates, and selecting an available vehicle by name. Completing a return submits one Paid settlement with rental price (daily rate × scheduled rental days), deposit, and additional charges; the deposit is included once, with no separate deposit transaction created in the staff flow. Return reports include the staff member and photos. Manager revenue and customer history use these saved reports and count only Paid transactions. Total Revenue includes all Paid transactions; Monthly Revenue uses their payment submission dates for the current month, independently of the selected rental reporting period. Staff pickups and returns appear in manager customer history when both dashboards use the same browser and origin. The manager can export a CSV for manual import into Google Sheets. This is not live Sheets sync, and browser storage/export is not secure: use sample data only, never real identity documents.

Staff and managers can set fleet status to Available, Unavailable, Rented, Maintenance, or Damaged. Status changes are shared across dashboard and customer pages in the same browser; customer listings and rental forms allow only vehicles marked Available, and the booking form checks again when submitted. These status changes are local demo data, not a live fleet system.
