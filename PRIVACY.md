# Freegaku privacy notice

Version 1.0 · 27 December 2026

Freegaku analyzes Japanese text in Firefox with a bundled dictionary. It does not send the pages you visit, their text or your reading statistics to AnkiConnect or to the developer. It contains no analytics or advertising.

## Local connection to Anki

When you select **Import vocabulary**, Freegaku contacts AnkiConnect at `http://127.0.0.1:8765` on this computer. It checks the API version, sends a search for the selected deck name and requests card details using the IDs returned by Anki. AnkiConnect returns card data including note fields, card types and intervals. Freegaku reads the configured field to build the vocabulary. It does not edit cards.

**Auto-sync every 30 min** is off by default. Enabling it starts an import immediately, repeats imports while Firefox is running and checks for overdue imports at startup. Turn it off to stop scheduled imports. The **Enabled** switch controls highlighting separately. Use the local connection only with a trusted AnkiConnect installation.

## Storage and page access

Firefox stores settings, the deck and field names, vocabulary entries (words, intervals and reading keys), the last successful sync time and any automatic sync error in extension-local storage. Page statistics are calculated in memory. A successful import replaces the previous vocabulary. A manual import of an empty deck offers to clear the vocabulary and stop auto-sync. Removing the extension normally removes its local storage.

Freegaku needs access to web pages to apply its highlights. The annotations are part of the page's document. Scripts on a page can inspect them and infer the learning category of a word on that page, including categories with their styling turned off. Switch off **Enabled** to remove annotations. To prevent access on subsequent visits, disable the extension before visiting the site.
