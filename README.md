# Perspective Meetings for the web

[Open Perspective Meetings](https://perspective-meetings-web-x56ep.ondigitalocean.app)

Save and organize meeting links, find them by name, provider or folder, and join when you are ready. Free and open source under the [MIT license](LICENSE).

## Using the library

Choose **Add meeting** to save a full link. Open a meeting for details, edit it to move it, or choose **Join** to open it. If your browser cannot launch the meeting app, use **Copy link** in details.

**This release stores meetings in the current browser profile.** Use a trusted profile. Anyone with access to it can read the links. Clearing site data, private browsing or changing domains can leave you without your library. Export a copy before switching browsers. There is no account or automatic synchronization in this release.

To transfer your library from the [Apple app](https://github.com/Techopolis/perspective-meetings) or [Windows app](https://github.com/Community-Access/perspective-meetings-windows), export a version 1 JSON file and select **Import**. Review the counts before confirming. Imports preserve existing meetings, including those in Trash. Export includes active meetings and folders. Files contain unencrypted meeting links and can include passcodes. Keep them private.

## Development

Use Node.js 24 and npm. No API keys or database are needed.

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

## Contributing

Use fictional data in issues, screenshots, fixtures and tests. Please never post a real invitation, link, passcode or backup. Include keyboard and screen reader steps with accessibility reports. Run the checks above before opening a pull request.

Pull requests to `main` run a container build and health check without production credentials. DigitalOcean App Platform watches the official repository's `main` branch through its GitHub integration. Each push or merge there starts a new deployment. The Docker build runs the same tests and type checks. To confirm a rollout, compare the [live revision](https://perspective-meetings-web-x56ep.ondigitalocean.app/api/health) with the full SHA on `main`. No deployment token is needed in GitHub Actions.

The synthetic transfer fixture comes from [Perspective Meetings for Apple](https://github.com/Techopolis/perspective-meetings/blob/e6ec2ce9a23586501f9222ea8947a5606bf15bea/docs/meetings-v1.json) under MIT. The Windows implementation is maintained by Jeff Bishop and Community Access.
