# Monaco Editor offline distribution

- Version: 0.45.0 (pinned; do not replace with latest without compatibility testing).
- Source: https://registry.npmjs.org/monaco-editor/-/monaco-editor-0.45.0.tgz
- npm integrity: sha512-mjv1G1ZzfEE3k9HZN0dQ2olMdwIfaeAAjFiwNprLfYNRSz7ctv9XuCT7gPtBGrMUeV1/iZzYKj17Khu1hxoHOA==
- Contents: package/min/vs, package/LICENSE, package/ThirdPartyNotices.txt.
- Reproduction: npm pack monaco-editor@0.45.0 --registry=https://registry.npmjs.org, extract the archive and copy the above paths. No root parser dependencies are changed.
- Runtime: same-origin AMD loader and workers; no CDN or runtime npm install.
- Smoke tests: validator/tools/rule-script-editor-browser-test.cjs serves real static resources with fixture API responses and tests the JavaScript worker.
- Compatibility: current Windows Edge tested. WebView2 109 cannot be launched as a standalone Playwright browser (exit 13); Win7 runtime compatibility remains unverified.
