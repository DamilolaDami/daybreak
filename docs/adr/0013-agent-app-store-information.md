# Agent App Store information and screenshot assets

Date: 2026-11-30

## Decision

Expose App Store category selection and age-rating declarations as read and propose tools, shared with the App Store page UI. Category and questionnaire edits produce draft plan steps. Only the approved-plan executor writes to Apple; it checks editability, target identity and the original field values again. Questionnaire answers have no default: a missing answer is unknown, never false. The agent asks the user for unknown features, content and regulatory facts. Apple computes the resulting age rating.

For autonomous screenshot uploads, expose bounded discovery of PNG/JPEG assets under the app's existing linked folder. Agents choose relative paths, or existing screenshot IDs, to describe a complete ordered set. Do not accept arbitrary absolute paths, hidden files, dependency directories or symlinks. Stage immutable, content-addressed copies before showing the plan, and retain the existing worker checksum verification and destructive confirmation for removals. File names are untrusted data.

Reuse the screenshot plan/apply path already used by the UI. Apple's OpenAPI 4.6.1 marks the older screenshot resources deprecated but still exposes them; migration of the entire screenshot manager to Asset Library is separate from exposing the existing workflow to agents. These tools neither capture the running app nor generate new screenshot artwork.

## References

- https://developer.apple.com/documentation/appstoreconnectapi/patch-v1-appinfos-_id_
- https://developer.apple.com/documentation/appstoreconnectapi/age-ratings
- https://developer.apple.com/documentation/appstoreconnectapi/uploading-and-managing-image-assets
- Apple's downloaded OpenAPI specification, version 4.6.1, for questionnaire fields and category filters.
