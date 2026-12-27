# Freegaku

## Summary

Highlight Japanese words on web pages by their learning status in your Anki deck. Imports use local AnkiConnect.

## Description

Read Japanese web pages with colors that reflect your own Anki progress. See which words are new, which you are learning, which you know and which are outside your deck.

- Color the text, underline words or combine both styles.
- Hide any category, adjust spacing and line thickness, and customize four colors. Choose from seven themed palettes including Gruvbox, Nord, Dracula and Catppuccin.
- Check the number and percentage of words in each category in the main document. Repeated words count each time.
- Refresh the vocabulary manually or enable automatic sync every 30 minutes.

To start, run Anki Desktop with AnkiConnect on the same computer. Open Freegaku, enter the deck and field containing Japanese vocabulary, and click Import vocabulary. Words with only new cards are new. For started cards, the longest interval determines the category. Above 30 days counts as known. Words without a dictionary reading may be skipped.

Page analysis runs in Firefox. Freegaku sends the selected deck name and card IDs to local AnkiConnect for imports and optional background sync. It stores the vocabulary and settings locally. Page scripts can inspect the annotations on their own pages. Auto-sync is off by default. The imported vocabulary remains available when Anki is closed.

## Submission details

- Platform — Firefox Desktop
- Category — Language Support
- License for the extension code — MIT
- Package — `dist/freegaku-1.0.zip`
- Reviewer notes — [AMO_REVIEW_NOTES.md](AMO_REVIEW_NOTES.md)
- Privacy notice — [PRIVACY.md](PRIVACY.md)

## Screenshot captions

1. **reading.png** — read japanese with colored underlines in gruvbox light.
2. **settings.png** — Compare category counts and adjust the highlighting in the toolbar panel.
3. **nord.png** — Use Nord text colors on a dark page.
