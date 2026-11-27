# AutoForge AI

Mobile-first autonomous task assistant project. Android app scaffold (Kotlin + Jetpack Compose) and CI APK build are being established.

## Current stage
- Telegram webhook echo backend: working (Cloudflare Worker; separate from this repository).
- Android app: initial Compose scaffold.
- GitHub Actions: debug APK build and artifact upload workflow.
- AI/web research and autonomous execution: not connected yet; this scaffold queues tasks locally only.

## Build
GitHub Actions runs on pushes to `main` and can be triggered manually. It builds a debug APK and uploads it as an artifact.

## Secrets
Never commit bot tokens, AI API keys, or webhook secrets. Keep credentials in Cloudflare secrets or GitHub Actions secrets.
