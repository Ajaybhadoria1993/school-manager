# Fonts on the server's PDFs

`NotoSansDevanagari-Regular.ttf` and `-Bold.ttf`: the "full" build (Hindi and English letters) from
https://github.com/notofonts/notofonts.github.io/tree/main/fonts/NotoSansDevanagari, downloaded 2026-12-17, unchanged.
Copyright 2022 The Noto Project Authors. SIL Open Font License 1.1 (the licence text is also inside each file).

Used by `src/utils/pdf/pdfKit.ts` for a line with Hindi in it; other lines use the PDF's own Helvetica.
`deploy/Dockerfile.api` copies `assets/` into the image.
