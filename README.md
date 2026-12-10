<p align="center">
  <img src="extension/icons/icon-128.png" width="96" alt="Tathabbut logo" />
</p>

<h1 align="center">تَثَبُّت · Tathabbut</h1>

<p align="center">
  <strong>إضافة متصفح تحمي خصوصيتك وتُخفي أو تستبدل المحتوى المسيء على فيسبوك محلياً 100%</strong><br />
  <strong>A privacy-first, reversible text filter for Facebook feeds — 100% local classification.</strong>
</p>

---

## Key Features · المزايا الرئيسية

- **100% Local Classification · تصنيف محلي بالكامل:** All text extraction, normalization, and classification run locally in your browser. No post text, comment text, author names, or Facebook URLs ever leave your device.
- **Arabic, Egyptian Dialect, Arabizi & English · دعم العربية واللهجة المصرية والفرانكو:** Dedicated rules for Egyptian Arabic profanity, obfuscated/split letters, Arabizi, threats, hate speech, and scam/spam patterns.
- **Tiered Sensitivity & Controls · حساسية حجب متدرجة:** Adjust blocking sensitivity (`50%–100%`), toggle categories, and reveal or re-hide any item with one click.
- **Optional Ajr Layanqate3 Integration · تكامل اختياري مع أجر لا ينقطع:** Optionally replace hidden content with verified reminders from [أجر لا ينقطع (Ajr Layanqate3)](https://github.com/FekyBaz/ajr_layanqate3) cached locally for 24 hours.
- **Dark & Light Mode + Local Diagnostics · الوضع الداكن والفاتح وسجل فحص محلي:** Supports Dark/Light themes and an opt-in local-only diagnostic counter (numbers only, no text).

---

## Privacy & Permissions · الخصوصية والصلاحيات

- **`storage`:** `chrome.storage.sync` for user preferences; `chrome.storage.local` for local diagnostic counts, 24h cached reminders, and optional pending view counts.
- **`alarms`:** Used only when `ajrContributeViews` (default: `false`, opt-in) is enabled, to flush anonymous aggregate view counts (`{ views: { "<uuid>": count } }`) every 30 minutes with `credentials: "omit"` and `referrerPolicy: "no-referrer"`.
- **Host access (`facebook.com` & `*.facebook.com`):** Used solely to inject the local content script and stylesheet on Facebook pages.

See [Privacy Policy](docs/PRIVACY.md), [Chrome Web Store Listing](docs/STORE_LISTING.md), [Responsible Filtering](docs/RESPONSIBLE_FILTERING.md), and [Threat Model](docs/THREAT_MODEL.md).

---

## Install Unpacked · التثبيت المحلي

1. Build from source below, or extract `release/tathabbut-local-rc1-0.2.0.zip`.
2. Open `chrome://extensions/` (or `brave://extensions/`).
3. Enable **Developer mode**, click **Load unpacked**, and select `extension/dist` (or the extracted folder).

## Build, Test & Package · البناء والاختبار والتغليف

```bash
cd extension
npm ci
npm test
npm run typecheck
npm run build
npm run package:release
```

## Contributing & Security · المساهمة والأمان

See [CONTRIBUTING.md](CONTRIBUTING.md), [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md), [SECURITY.md](SECURITY.md), and [LICENSE](LICENSE) (MIT).
