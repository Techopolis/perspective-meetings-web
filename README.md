# Perspective Meetings for the web

[Open Perspective Meetings](https://perspectivemeetings.com)

Save and organize meeting links, find them by name, provider or folder, and join when you are ready. Free and open source under the [MIT license](LICENSE).

## Using the library

Choose **Add meeting** to save a full link. Open a meeting for details, edit it to move it, or choose **Join** to open it. If your browser cannot launch the meeting app, use **Copy link** in details.

**This browser only** keeps links in your current profile. Anyone with access to that profile can read them. Clearing site data, private browsing or changing domains can leave you without your library. Export a copy before switching browsers.

Choose **Sign in** to open the My Techopolis sign-in page. Use your email and password or choose Google or Apple when available. Use the same sign-in method on each device. Choosing Hide My Email with Apple may create a separate account. Choose **Forgot password?** for a reset link or **Back to Meetings** to return to your browser library.

New users can choose **Create an account**. If you sign up with email, open the verification link in your inbox and choose **Check verification** in Meetings. You can request another email from the verification page.

Signing in with a verified email opens your separate cloud library. Online changes save to the server. Choose **Sync now** to fetch newer changes in another tab or on another device. If someone else edited the library first, keep a copy of your draft before refreshing. Sign out on shared devices.

Select your name in the header to open **Profile settings** after verifying your email. Your name, photo, job title and bio come from [My Techopolis](https://techopolis.app/profile). **Save changes** updates your shared profile. Other connected sites see your changes when they reload. If you write Techopolis blog posts, your name, photo and bio can also appear on them.

Choose a picture or select **Remove picture** and save to return to initials. Meetings sends only a cropped square thumbnail. If you choose [Gravatar](https://gravatar.com), your browser sends a hash of the selected email and your IP address to Gravatar. Meetings skips Apple private relay addresses.

In **Profile settings**, open **Imports and exports** to transfer files or choose **Import from this browser** and review the counts. The browser copy stays intact. The list shows the last 20 recorded web transfers for this account, including dates, counts and skipped meetings. A prepared export means Meetings handed the file to your browser. Check your downloads to confirm it was saved. Earlier transfers, canceled previews, failed attempts and signed-out activity are excluded. History contains no file names, files, meeting names, links or passcodes.

Cloud storage includes complete links and passcodes, encrypted on the server. The service can decrypt them to process your requests. Trash is retained until restored. There is no permanent delete or automated account cleanup in this initial API. Downloaded exports are unencrypted.

The [sync API](docs/sync.md) is ready for native integration. Automatic syncing in the current iOS and Windows apps still needs client updates.

To transfer your library from the [Apple app](https://github.com/Techopolis/perspective-meetings) or [Windows app](https://github.com/Community-Access/perspective-meetings-windows), export a version 1 JSON file and select **Import**. Review the counts before confirming. Imports preserve existing meetings, including those in Trash. Export includes active meetings and folders. Files contain unencrypted meeting links and can include passcodes. Keep them private.

## Development

Use Node.js 24 and npm. The browser-only mode runs without a database or Firebase project.

```sh
npm ci
npm run dev
```

Open http://localhost:3000. Run `npm run check` to run library tests, type checking and the production build.

## Self-hosting

```sh
docker build -t perspective-meetings .
docker run --rm -p 3000:3000 perspective-meetings
```

Use HTTPS on a stable origin for browser storage, clipboard access and UUID generation. The container listens on port 3000. `GET /api/health` returns a status and an optional public commit SHA supplied by the RELEASE_SHA environment variable.

### Optional cloud library

Use your own Firebase project with email/password enabled, a dedicated PostgreSQL database and an application login with no administrative privileges. Apply [the sync schema](db/001_sync.sql) and [transfer history migration](db/002_transfers.sql) once in order as database owner before deploying the web image. Existing sync installations need only the second command. Never point these at another app’s database.

```sh
psql -X -d perspective_meetings -v app_role=perspective_meetings -f db/001_sync.sql
psql -X -d perspective_meetings -f db/002_transfers.sql
```

Supply these runtime environment variables using your deployment provider’s secret settings. Keep credentials, service accounts, private keys and local environment files out of Git.

| Setting | Purpose |
| --- | --- |
| `PUBLIC_FIREBASE_API_KEY`, `PUBLIC_FIREBASE_AUTH_DOMAIN`, `PUBLIC_FIREBASE_PROJECT_ID`, `PUBLIC_FIREBASE_APP_ID` | Public Firebase web app configuration. These four values are returned to the browser by `GET /api/v1/auth/config`. |
| `PUBLIC_FIREBASE_GOOGLE_DOMAINS`, `PUBLIC_FIREBASE_APPLE_DOMAINS` | Optional comma-separated hostnames for each provider. Empty lists keep the respective sign-in buttons hidden. |
| `PUBLIC_APPLE_SERVICES_ID` | Public Apple Services ID for the Sign in with Apple JS popup. Leave unset if Firebase handles the entire Apple OAuth code flow. |
| `PGHOST`, `PGPORT`, `PGDATABASE`, `PGUSER`, `PGPASSWORD` | PostgreSQL application login. Limit trusted sources to your app. Each server process uses at most two connections. |
| `PG_CA_BASE64` | Base64 of the database CA certificate in PEM format for TLS verification. |
| `SYNC_ENCRYPTION_KEY` | Private, stable 32-byte random key encoded as 64 hex characters. Generate once, keep a separate secure backup and preserve it across deployments. |

Shared profile editing requires the My Techopolis Firebase project and the website’s shared profile endpoint. Deploy the website endpoint before the product clients. Other Firebase projects keep library and transfer functionality and never forward their credentials to the website.

### Google and Apple sign-in

Enable the desired providers in Firebase Authentication and add each exact site hostname under **Settings → Authorized domains**. Set the corresponding domain lists above to the same hostnames, without schemes or paths. Use the existing Firebase `https://<authDomain>/__/auth/handler` callback for [Google](https://firebase.google.com/docs/auth/web/google-signin) and any Firebase-managed OAuth code flow.

For the Meetings deployment, configure the same Services ID in Firebase's Apple provider and `PUBLIC_APPLE_SERVICES_ID`. In Apple Developer, associate that service with the primary app, add each website hostname and register its exact HTTPS root URL, including the trailing slash. [Sign in with Apple JS](https://developer.apple.com/documentation/signinwithapple/configuring-your-webpage-for-sign-in-with-apple) opens a popup. Meetings checks the returned state and passes the ID token and one-time nonce to [Firebase Authentication](https://firebase.google.com/docs/auth/web/apple) for verification. Only Firebase ID tokens are accepted by the sync API. Register the Firebase sender with Apple's private email relay for Hide My Email. Never put Apple private keys in this project.

The sign-in artwork comes from [Google Identity](https://developers.google.com/identity/branding-guidelines) and [Sign in with Apple](https://developer.apple.com/documentation/signinwithapple/displaying-sign-in-with-apple-buttons-on-the-web). The marks belong to their respective owners.

### Operations

`GET /api/v1/ready` checks runtime configuration and the database schema. For integration tests apply both migrations to a disposable test database and set `MEETINGS_TEST_DATABASE_URL` to its restricted login before running `npm test`. The tests write synthetic rows and never require production data. CI uses a disposable PostgreSQL 17 instance.

For rollback, deploy the previous web image and leave the additive schema intact. To recover data, restore the database backup into a separate database with the matching encryption key and verify a known library before switching over. Replacing the key without migrating existing data makes it unreadable.

## Contributing

Use fictional data in issues, screenshots, fixtures and tests. Please never post a real invitation, link, passcode or backup. Include keyboard and screen reader steps with accessibility reports. Run the checks above before opening a pull request.

Pull requests to `main` run a container build and health check without production credentials. DigitalOcean App Platform watches the official repository's `main` branch through its GitHub integration. Each push or merge there starts a new deployment. The Docker build runs the same tests and type checks. To confirm a rollout, compare the [live revision](https://perspectivemeetings.com/api/health) with the full SHA on `main`. No deployment token is needed in GitHub Actions.

The [app icons](https://github.com/Techopolis/perspective-meetings/tree/e6ec2ce9a23586501f9222ea8947a5606bf15bea/apple/Perspective%20Meetings/Assets.xcassets/AppIcon.appiconset) and [synthetic transfer fixture](https://github.com/Techopolis/perspective-meetings/blob/e6ec2ce9a23586501f9222ea8947a5606bf15bea/docs/meetings-v1.json) come from Perspective Meetings for Apple under MIT. The Windows implementation is maintained by Jeff Bishop and Community Access.
