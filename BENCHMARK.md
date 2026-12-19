# Reference app: Whiskiki (위스키키)
Reviewed 2026-12-05 from public store descriptions and reviews, not a hands-on installation.
- Google Play: https://play.google.com/store/apps/details?id=com.jaemi.whisky.whiskiki&hl=ko
- App Store: https://apps.apple.com/kr/app/id6692628905

## Lessons for our own cabinet
- Reduce entry friction with product search and verified autofill (name, type, country, image where licensed).
- Add optional taste descriptors and serving method to quick tasting notes; allow multiple dated notes per bottle, including tastings outside the home.
- Preserve a visually rewarding collection, but distinguish actual owned bottles, finished bottles and tasting-only records.
- Reviews report backup loss and request sorting; prioritize reliable native export/import and stable signing before real use. Keep existing sorting.
- Support wine and other spirits as well as whisky, and food pairing from owned stock.
- Do not reuse competitor name, branding, screenshots, assets, proprietary catalogue or source code. Provisional display name: 나의 술장.

## Implementation sequence
P0: installable debug APK, native backup/share, safe data migration, device acceptance; address existing review PR #8.
P1: blank first-run cabinet, searchable verified product data and Korean/English aliases, faster manual entry.
P2: independent dated tasting journal, optional flavor tags and serving method; opened/remaining inventory; food pairing.
