# Where the methods come from

What was read before the skin, hair and cloth were built, what was used, and how
the result measures. "Read" means the source itself was opened. "Seen" means only
an abstract or a search summary.

## The three findings that decided the skin

1. **Colour has to be worked out over many wavelengths, not in red, green and
   blue.** Donner and Jensen (2006) say that turning the spectra into three
   numbers first loses how the layers act on each other. A rough check of my own
   gave errors of 5 to 12 (ΔE76), which anyone can see. So the spectra are worked
   out beforehand and the shader reads a table by melanin and blood, as Jimenez
   and others did in 2010.
2. **Melanin is a filter on top; the light spreads below it.** Weyrich and others
   measured 149 people and found that the distance light travels in skin differs
   little between them. So one red glow for everyone is wrong: colour and distance
   both come from the same photon table here. The sources do not agree how much
   shorter the distance is in dark skin.
3. **Shine does not follow skin tone.** The reflection at the surface is the same
   for every skin, about 2.8 %. On dark skin it carries most of the form. Kim and
   others (2021) show that translucency is what matters for light skin only, and
   that most papers tested nothing else.

## Skin

| Part | Method | Source |
|---|---|---|
| Layers and pigments | melanin over blood, two kinds of melanin, oxygen | [Donner and Jensen 2006](https://graphics.ucsd.edu/~henrik/papers/skin_bssrdf/skin_bssrdf.pdf), [Donner 2008](https://gfx.cs.princeton.edu/pubs/Donner_2008_ALH/donner08hskin.pdf), read |
| Table by melanin and blood, blush by blood | cube-root axes | [Jimenez 2010](https://www.iryoku.com/skincolor/downloads/A-Practical-Appearance-Model-for-Dynamic-Facial-Color.pdf), read |
| Absorption | haemoglobin after Prahl, melanin after Jacques | [omlc.org](https://omlc.org/news/jan98/skinoptics.html), read |
| Light under the skin | normalised diffusion on a disc on the screen | Christensen and Burley 2015; Golubev 2018, read |
| Light level | a table by angle and curvature | Penner 2011, read |
| Distance light travels | measured on 149 people | [Weyrich 2006](https://www.merl.com/publications/docs/TR2006-071.pdf), read |
| Less sparkle from pores | roughness from how the normal varies | [Tokuyoshi and Kaplanyan 2019](https://www.jp.square-enix.com/tech/library/pdf/ImprovedGeometricSpecularAA.pdf), read |
| Fairness | tested on ten tones, albinism and vitiligo | [Kim 2021](https://arxiv.org/abs/2103.15163), read |

## Water and sweat

- A film of water makes a surface smooth, and light that is trapped in it makes
  what lies below darker and stronger in colour. It does not raise the reflection
  of skin: water reflects about 2 %.
  [Lagarde, Water drop 3a](https://seblagarde.wordpress.com/2013/03/19/water-drop-3a-physically-based-wet-surfaces/), read.
- His strong darkening is meant for stone and earth. On skin 5 to 15 % is used
  here. **I found no measurement of how much wet skin darkens**, so this is a guess.
- Water stands in drops on the forearm and spreads on an oily forehead. Seen only.
- Lines of running water are traced down the mesh beforehand.

## Age

What the years do to the face, in the order it shows, after medical papers:
crow's feet and under the eyes from about 30, forehead and the line from nose to
mouth from the early 30s, frown from about 40, corners of the mouth, lips and
cheeks from the mid 40s. Lips get thinner, ears longer, spots and an uneven tone
come with sun. Used for `lines` and `ageing.js`:
PubMed [24267416](https://pubmed.ncbi.nlm.nih.gov/24267416/),
[16154324](https://pubmed.ncbi.nlm.nih.gov/16154324/),
[30381859](https://pubmed.ncbi.nlm.nih.gov/30381859/),
[19338976](https://pubmed.ncbi.nlm.nih.gov/19338976/);
[PMC4756870](https://pmc.ncbi.nlm.nih.gov/articles/PMC4756870/),
[PMC7984336](https://pmc.ncbi.nlm.nih.gov/articles/PMC7984336/),
[PMC5524771](https://pmc.ncbi.nlm.nih.gov/articles/PMC5524771/).
Hands and forearms lose volume, so tendons, veins and knuckles stand out:
[PMC7023972](https://pmc.ncbi.nlm.nih.gov/articles/PMC7023972/),
[PMC10063163](https://pmc.ncbi.nlm.nih.gov/articles/PMC10063163/),
[PMC8862723](https://pmc.ncbi.nlm.nih.gov/articles/PMC8862723/).
Most of these were seen as abstracts and summaries. The ages are my reading of
them, not a table from one study.

## Hair, cloth

- Light on a strand after Marschner (2003) in the short form of Karis (2016). The
  first try was made with any-hair (Apache 2.0). Its strands were too thin and even
  for this style, so the shipped hair grows from modelled locks. Nothing of
  any-hair is in the game.
- Cloth: extended position-based dynamics, Macklin and others (2016), in short
  steps, on the processor. Threads close up: parallax occlusion mapping.
- Embroidery: single stitches with a direction, lit as satin.

## How it measures

| Check | Result |
|---|---|
| Colour against 100 measured skins (NIST) | ΔE00 mean 0.54, median 0.47, 95 % below 1.07, worst 1.42 |
| Colour against 200 measured skins of all groups (ISSA) | mean 0.71, median 0.63, 95 % below 1.68, worst 4.23 |
| Outline of the face against the picture | 0.62 pixels |
| Lips against the picture | 0.35 pixels |

For each measured skin the pigments were fitted first, so this shows that the
model can reach the colours of real skin, not that it guesses them. A difference of
about 1 can just be seen side by side.

**Not checked:** whether the material keeps energy (furnace test), sparkle in
motion, the error of adding coloured lamps in three channels instead of a
spectrum, and every person under every effect.

## Licences

| Used | Licence | Shipped |
|---|---|---|
| GNM Body | Apache 2.0 | changed mesh and skeleton, text in `LICENSE-GNM.txt` |
| NIST skin reflectance | public domain | no, only used to test |
| ISSA skin reflectance | paper says CC BY 4.0, the file's page names none | no, only used to test |
| Absorption data (omlc) | no licence stated; facts, cited | only numbers made from them |
| Everything else | written for this project from the papers | yes |
