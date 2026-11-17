# SabiBudget

Private source backup exported from the AppDeploy production app.

## Source snapshot
- AppDeploy app ID: `pocketbudget-b0pulv`
- Source snapshot version: `1794390795659`
- Git branch: `main`

## Included
- React/Vite application source
- Backend API source
- Styles, build configuration, TypeScript configuration
- AppDeploy authentication configuration and QA test definitions

## Important deployment notes
This is a source backup, not yet a verified standalone deployment.
The app source imports `@appdeploy/client` and the backend imports `@appdeploy/sdk`; these are platform-provided integrations and are not ordinary npm dependencies in the exported package manifest.
The following binary assets from AppDeploy's resource inventory have not been copied into this repository yet:
- `public/resources/pocketbudget-human.png`
- `public/resources/pocketbudget-mascot.png`
- `public/resources/pocketbudget-more-wallet.png`
- `public/resources/pocketbudget-signin-animation.mp4`
- `public/resources/sabibudget-hero.png`
- `public/resources/sabibudget-icon.png`

No credential-like API keys or private-key patterns were found in the reviewed text source files. Do not commit production secrets, user data, or environment files.

## Authentication note
The exported snapshot currently contains the AppDeploy authentication configuration. It does not contain a Privy integration. Authentication migration must be implemented and tested separately before treating this repository as the Privy-based application.
