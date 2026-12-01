# Salon Billing System

A comprehensive salon billing and management system with role-based authentication.

## Features

- **Role-Based Authentication**: Admin and Staff login with different access levels
- **Billing Management**: Create and manage customer bills
- **Staff Management**: Add, edit, and manage staff members (Admin only)
- **Expense Tracking**: Track salon expenses
- **Reports & Analytics**: View sales reports and analytics
- **Credential Management**: Admin can create login credentials for staff

## Setup Instructions

### Option 1: Using Python (Recommended)
1. Open terminal/command prompt in the project folder
2. Run one of these commands:
   ```bash
   # Python 3
   python -m http.server 8000
   
   # Python 2
   python -m SimpleHTTPServer 8000
   ```
3. Open browser and go to: `http://localhost:8000`

### Option 2: Using Node.js
1. Install a simple HTTP server:
   ```bash
   npm install -g http-server
   ```
2. Run the server:
   ```bash
   http-server -p 8000
   ```
3. Open browser and go to: `http://localhost:8000`

### Option 3: Using Live Server (VS Code)
1. Install "Live Server" extension in VS Code
2. Right-click on `index.html` and select "Open with Live Server"

## Default Login Credentials

### Admin
- **Username**: `admin`
- **Password**: `admin123`
- **Access**: Full access to all features

### Staff
- Staff credentials are created by admin through the Staff Management → Login Credentials section

## File Structure

```
salon-billing-system/
├── index.html          # Main dashboard
├── login.html          # Login page
├── bill.html           # Billing management
├── expenses.html       # Expense tracking
├── staff.html          # Staff management (Admin only)
├── app.js              # Main application logic
├── bill.js             # Billing functionality
├── expenses.js         # Expense functionality
├── styles.css          # Main stylesheet
├── expenses-styles.css # Expense-specific styles
└── firebaseConfig.js   # Firebase configuration
```

## Important Notes

- **CORS Issue**: The application must be run through a local server (not opened directly as file) due to CORS restrictions
- **Firebase**: The application uses Firebase for data storage
- **Role-Based Access**: Staff users cannot access staff management features
- **Browser Compatibility**: Works best with modern browsers (Chrome, Firefox, Safari, Edge)

## Troubleshooting

### CORS Error
If you see CORS errors, make sure you're running the application through a local server, not opening the HTML files directly.

### Firebase Connection Issues
The application will work with local storage if Firebase is not available, but some features may be limited.

### Function Not Defined Errors
Make sure all JavaScript files are loaded properly and the application is running through a local server.

## Supabase setup

The app uses Supabase (database + auth). URL and publishable key are set at the top of `auth.js`. The live project is in the Mumbai region (ap-south-1) for speed.

1. Supabase dashboard -> SQL Editor: paste and run `schema.sql` (creates the tables and row level security).
2. Authentication -> Users -> Add user -> **Create new user**: e-mail `admin@salon.app`, a strong password, tick "Auto Confirm User".
3. Run locally: `powershell -ExecutionPolicy Bypass -File serve.ps1`, then open http://localhost:5500/

Login: the only login is the administrator (username `admin`). Staff members are records used for billing and reports; they do not log in. The password is stored only by Supabase Auth.