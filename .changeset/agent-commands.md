---
"@daybreak/desktop": minor
---

The agent can run commands in your app's code, such as `flutter analyze`, `./gradlew test` or a fastlane lane. Commands you allow in Settings → Apps → Commands run straight away; anything else shows a card in chat with the exact command, and runs only when you click Run. Every run uses a fresh copy of the latest commit, never your checkout, and its output streams live with a Stop button.
