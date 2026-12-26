# DANA – Disaster Aid Coordination System

A web-based disaster aid coordination system designed to support the coordination of evacuation centres, donations, and emergency supply requests.

**Repository:** [DANA-Disaster-Aid-Coordination-System](https://github.com/sheereeniman/DANA-Disaster-Aid-Coordination-System)

## Project Overview

DANA provides a centralized web interface for different users involved in disaster-aid coordination. The system includes separate interfaces for donors, evacuation-centre (PPS) managers, and administrators.

The application uses Firebase services for authentication, data storage, server-side functions, and website hosting.

## Main Modules

### Donor
- Register and log in to an account.
- Browse evacuation centres and view centre details.
- Browse and support emergency supply requests.
- View donation history.
- Manage profile information.

### PPS Manager
- Access the PPS manager dashboard.
- View and manage assigned evacuation-centre information.
- View incoming donations.
- Manage supply requests.
- Track donation fulfilment.
- Manage account settings.

### Administrator
- Access the administration dashboard.
- Review and manage evacuation-centre applications.
- Manage evacuation centres and PPS manager accounts.
- View donation records.
- Manage supply requests and fulfilment tracking.
- View system activity and administrator settings.

## Technology Stack

| Area | Technology |
|---|---|
| Front end | HTML, CSS, JavaScript |
| Authentication | Firebase Authentication |
| Database | Cloud Firestore |
| Server-side operations | Firebase Cloud Functions |
| Hosting | Firebase Hosting |
| Security | Cloud Firestore Security Rules |
| Testing | Firebase Local Emulator Suite and `@firebase/rules-unit-testing` |
| Runtime for Cloud Functions | Node.js 22 |

## Repository Structure

```text
DANA/
├── firestore-rules-tests/     # Firestore security rules tests
├── functions/                 # Firebase Cloud Functions
│   ├── index.js
│   └── package.json
├── public/                    # Website files served by Firebase Hosting
│   ├── css/                   # Stylesheets
│   ├── js/                    # Front-end JavaScript
│   └── *.html                 # Website pages
├── .firebaserc                # Firebase project alias configuration
├── firebase.json              # Firebase Hosting, Firestore and Functions config
├── firestore.indexes.json     # Firestore index definitions
├── firestore.rules            # Firestore security rules
└── package.json
```

## Requirements

Before running or deploying the project, install:

- [Node.js](https://nodejs.org/) (Node.js 22 is used by the Cloud Functions runtime)
- [npm](https://www.npmjs.com/)
- [Firebase CLI](https://firebase.google.com/docs/cli)
- A Firebase project with the required services enabled

Install the Firebase CLI if it is not already installed:

```bash
npm install -g firebase-tools
```

Sign in to Firebase:

```bash
firebase login
```

## Local Setup

1. Clone the repository:

   ```bash
   git clone https://github.com/sheereeniman/DANA-Disaster-Aid-Coordination-System.git
   cd DANA-Disaster-Aid-Coordination-System
   ```

2. Install Cloud Functions dependencies:

   ```bash
   cd functions
   npm install
   cd ..
   ```

3. Select or configure a Firebase project:

   ```bash
   firebase use --add
   ```

   Choose a Firebase project that you own or are authorized to use. Configure the web Firebase settings in `public/js/firebase.js` for that project.

4. Run the local website using Firebase Hosting's local emulator:

   ```bash
   firebase emulators:start --only hosting
   ```

   Open the local URL printed by the Firebase CLI.

> The website also depends on Firebase Authentication, Firestore, and the configured Cloud Functions. Enable and configure these services in your Firebase project before testing the complete application.

## Firebase Configuration

The repository contains Firebase configuration files for Hosting, Firestore, indexes, and Cloud Functions.

For your own deployment:

1. Create or select a Firebase project.
2. Enable Firebase Authentication and configure the sign-in methods used by the application.
3. Create the Cloud Firestore database in the required region.
4. Update the Firebase web configuration in `public/js/firebase.js`.
5. Select your project with `firebase use --add`.
6. Review the Firestore rules and indexes before deployment.

The current Firebase configuration uses the `asia-southeast1` region for Firestore and Cloud Functions. Keep the services in compatible regions when configuring your own project.

## Deployment

Review your Firebase project selection and configuration before running deployment commands.

Deploy the website only:

```bash
firebase deploy --only hosting
```

Deploy Firestore rules and indexes:

```bash
firebase deploy --only firestore
```

Deploy Cloud Functions:

```bash
firebase deploy --only functions
```

Deploy all configured Firebase resources:

```bash
firebase deploy
```

**Important:** Deploying rules, indexes, or functions changes resources in the selected Firebase project. Confirm that the selected project is the intended project before deploying.

## Firestore Security Rules Tests

The repository includes Firestore security rules tests in `firestore-rules-tests/`.

The tests use the Firebase Local Emulator Suite and a dedicated demo project ID (`demo-dana-validation`). They are designed to test Firestore rules against simulated user roles and records, rather than the live project.

Start the Firestore emulator and run the test script with:

```bash
firebase emulators:exec --only firestore --project demo-dana-validation "node firestore-rules-tests/dana-rules.test.mjs"
```

The test script loads `firestore.rules` and clears data in its local emulator environment. Do not change the test project ID to a live Firebase project.

## Security Notes

- Never commit service-account JSON files, private keys, passwords, access tokens, `.env` files, private backups, or real user data.
- The Firebase web configuration in `public/js/firebase.js` is client-side configuration; it is not a substitute for Firestore Security Rules.
- Keep Firestore Security Rules enabled and review them before deployment.
- Use test or synthetic records when demonstrating the application publicly.
- Administrative scripts that use Firebase Admin SDK credentials require a separately supplied service-account credential. Those credentials are intentionally not included in this repository.
- Do not run data-cleanup, backup, or administrative scripts against a live Firebase project unless you understand their effects and have explicitly authorized the operation.

## Project Status

This repository contains the DANA web application, Firebase configuration, Cloud Functions, Firestore rules, and Firestore rules tests.

Deployment and configuration should be completed against a Firebase project that the operator is authorized to manage.

## Author

**GitHub:** [@sheereeniman](https://github.com/sheereeniman)

## License

No license has been added to this repository. All rights are reserved by the repository owner unless a license is added.
