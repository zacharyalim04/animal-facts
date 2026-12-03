# 🐾 Wild Facts

A cute, offline-friendly iPhone web app with **2,056 animal facts about 770 animals**, sorted by category and by region and country, with a Fact of the Day.

- **Today**: greeting, Fact of the Day (changes at midnight Pacific time and won't repeat until it has gone through every fact), a "Surprise me" button, a streak counter and a count of facts you've discovered
- **Animals**: 8 categories (Mammals, Marine Mammals, Birds, Reptiles, Amphibians, Fish & Sharks, Sea Creatures, Insects & Spiders)
- **World**: 8 regions and more than 150 countries and places
- **Search**: any word, animal or country
- **Saved**: your favorite facts, stored on your phone
- **🔔**: step-by-step setup for fact notifications at 8am, 2pm and 8pm

Each fact lists the organization it is credited to (National Geographic, Smithsonian, NOAA, Monterey Bay Aquarium, San Diego Zoo Wildlife Alliance, the Australian Museum, the Natural History Museum in London, the Cornell Lab of Ornithology, WWF and others). Source links search that organization's own website for the animal, so they never lead to a dead page.

## Put it online (GitHub Pages, free)

1. On github.com, create a new **public** repository named `animal-facts`.
2. Push this folder to it, or use **Add file → Upload files** and drag in everything in this folder.
3. In the repo, open **Settings → Pages**. Set **Source: Deploy from a branch**, **Branch: main**, folder **/ (root)**, then **Save**.
4. After about a minute the app is live at `https://YOUR-USERNAME.github.io/animal-facts/`.

## Install on iPhone

Open that link in **Safari** → tap **Share** → **Add to Home Screen**. Open it once while you have internet. After that, every fact works offline.

## Notifications at 8am, 2pm and 8pm

Open the app and tap 🔔. It walks you through a 3-minute setup in Apple's Shortcuts app (one shortcut plus three Time of Day automations). Each notification is a random fact pulled from `facts-depth-N.txt`, where N (1 to 5) matches the depth slider in the app. `facts.txt` holds every fact if you want all levels mixed.

## Adding or editing facts

Facts live in plain text files in `data/src/`:

```
# category: mammals
@ Giant Panda | 🐼 | asia | China | si, wwf, natgeo
- A fact about pandas.
- A fact credited to a specific source. [natgeo]
```

Every animal also needs a line in `data/taxonomy/*.txt` (`Name | Scientific name | rank (blank = species) | what the name means | optional new display name`); the build stops if one is missing.

Then run `node build.mjs` to regenerate `data/facts.json` and `facts.txt`, and push. The build also checks for duplicate facts, unknown sources and typos in region names. Phones pick up the new facts the next time they open the app online.

## Photos

Each animal's photo comes from [iNaturalist](https://www.inaturalist.org) under an open licence
(CC0, public domain, CC BY, CC BY-SA, CC BY-NC or CC BY-NC-SA). The photographer and licence show under each fact,
linked to the original photo. Credits live in `data/photos.json`; the small WebP files are in `images/a/`.
To add photos for new animals, run `python3 tools/fetch-photos.py --all` (it skips animals that already have one),
then `node build.mjs`.
