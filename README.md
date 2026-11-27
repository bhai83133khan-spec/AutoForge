# AutoForge AI

Mobile-first autonomous task assistant (Kotlin + Jetpack Compose).

## Current implementation
- Telegram Worker webhook echo backend exists separately in Cloudflare.
- Android task runner UI accepts plain-language goals.
- Gemini API key can be entered in-app and is saved locally on the device (masked while editing).
- Task execution calls Gemini 2.5 Flash with Google Search grounding enabled, asking it to plan, research, execute response-level work, verify, and report.
- Task queue and latest task report are shown in the app during the session.
- Android INTERNET permission added.
- GitHub Actions builds debug APK and uploads it as a workflow artifact.

## Boundaries / next integrations
- This is not yet a full autonomous computer-use agent. It cannot silently install apps, make external account changes, commit code, or perform actions requiring credentials/permissions.
- Task queue is currently in-memory (not persistent across app restarts).
- Gemini API key is stored in app SharedPreferences; this is device-local but not encrypted. Prefer a secure backend or encrypted storage before production use.
- Telegram command routing, durable task storage, agent tools, explicit action approval, worker-agent orchestration, and unattended background execution are future stages.

## Build
Pushes to main or manual workflow dispatch builds a debug APK and uploads it as `AutoForge-debug-apk`.

## Secrets
Never commit bot tokens, AI API keys, or webhook secrets to GitHub.
