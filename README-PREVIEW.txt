SMV Control Center — Source Preview

This repository contains the React/Vite source copied from the verified feature branch of the main project. It is a separate preview repository and does not deploy to Firebase Hosting or modify production Firestore data.

Run: npm install && npm run dev
Build check: npm run build

Firebase configuration is read from Vite environment variables:
VITE_FIREBASE_API_KEY
VITE_FIREBASE_AUTH_DOMAIN
VITE_FIREBASE_PROJECT_ID
VITE_FIREBASE_APP_ID

Use private StackBlitz environment variables for a live authenticated preview. Never commit .env files, service-account keys, or private credentials. Without these values the app intentionally shows the Firebase setup screen.

Source baseline: feature/smv-category-folder-management
