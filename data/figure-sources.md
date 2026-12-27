# Where the constellations’ figures come from

## The drawings

`data/figures/*.bin` hold the outlines, ink lines and painted light of 22 constellation figures. We traced 21 of them from the illustrations **Johan Meuris** made for the western sky culture of the planetarium program [Stellarium](https://stellarium.org). His pictures are under the [Free Art License 1.3](https://artlibre.org/licence/lal/en/), as [Stellarium’s description](https://github.com/Stellarium/stellarium-skycultures/blob/master/western/description.md) says.

The last one, the **Southern Cross**, we drew ourselves, as a cross set with gems. It is under the same licence.

What we changed: each picture was cut into lines and a small picture of its light and shade. The app gives them a relief, engraves them again in points of light, and moves them. Besides that:

- Orion and the Southern Cross are turned so that north is up. Leo, Aries, Gemini and Cassiopeia are turned a little clockwise and Virgo anticlockwise, so that they stand as people know them.
- Virgo and Andromeda have dresses of ours, with folds, and a loose lock of Andromeda’s hair is gone.
- Aries has a fleece of curls, rings on his horns and a face, all of ours.
- The faces of Virgo, Andromeda, Gemini and Sagittarius are drawn again, for eyes and lips were too small to be seen.
- The strings of Lyra and of the Archer’s bow are lines of light instead of ink. Libra’s chains are drawn again.
- The Archer’s bow and Pegasus’s near wing are lighter, and a fold under Pegasus’s belly is closed.

The files in `data/figures` are therefore under the **Free Art License 1.3** as well. You may copy, share and change them, as long as you say who made the originals, link to them, and pass them on under the same licence. The rest of this project isn’t affected.

`js/atlas/plates.js` says where each drawing hangs in the sky. That comes from the stars Stellarium pins the same illustrations to.

## How far away the stars are

When a figure comes apart, each star goes to its true distance.

- For the stars on the cards the distances are those in `js/atlas/facts.js`, see [sky-sources.md](sky-sources.md).
- For the other stars of the lines they are in `js/atlas/plates.js`. They come from the parallaxes ESA’s Hipparcos satellite measured, in van Leeuwen’s new reduction of 2007, [VizieR catalogue I/311](https://cdsarc.cds.unistra.fr/viz-bin/cat/I/311).
- Two of them come from ESA’s [Gaia](https://www.cosmos.esa.int/web/gaia) instead: Xi Ursae Majoris, which has no distance in that reduction, and Mu Sagittarii, which is too far away for it.
