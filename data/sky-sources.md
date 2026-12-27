# Sky sources

The star catalog, star names, and constellation figures are adapted from Olaf Frohn’s d3-celestial data under the BSD 3-Clause license. The app keeps the magnitude-6 catalog and three fainter figure stars from the magnitude-8 catalog, plus the paths, English meanings, and names needed for the reveal. Serpens uses one entry with both of its figures. [d3-celestial source at 7e720a3](https://github.com/ofrohn/d3-celestial/tree/7e720a3de062059d4c5400a379146a601d9010e0/data) · [License](d3-celestial-LICENSE.txt)

The orbital Milky Way is a 4096 × 2048 sRGB JPEG conversion of the linear, celestial-coordinate Milky Way layer from Ernie Wright’s *Deep Star Maps 2020*. That layer omits the bright Hipparcos and Tycho stars. Map credit to NASA Goddard Space Flight Center Scientific Visualization Studio and ESA/Gaia/DPAC (Gaia DR2). [NASA SVS source](https://svs.gsfc.nasa.gov/4851/) · [Public-domain usage](https://svs.gsfc.nasa.gov/help/)

## Pictures of the worlds

All of these are in the public domain. We cropped, resized and recoloured them, and turned heights into slopes.

- **Earth by day**, `earth_day.webp`: NASA’s Blue Marble Next Generation, with the sea floor and hills from NOAA’s ETOPO5. [Blue Marble](https://science.nasa.gov/earth/earth-observatory/blue-marble-next-generation/) · [ETOPO5](https://www.ngdc.noaa.gov/mgg/global/relief/ETOPO5/)
- **Earth’s clouds**, `earth_sky.webp`: the real sky of 22 September 2023, seen by VIIRS on NOAA-20 and Suomi NPP, from [NASA GIBS](https://nasa-gibs.github.io/gibs-api-docs/).
- **City lights**, `earth_lights.webp`: NASA’s Black Marble (VIIRS), also from GIBS.
- **Heights on Earth**, `earth_relief.webp`: ETOPO5, as above.
- **Heights on the Moon**, `moon_relief.webp`: measured by LOLA on the Lunar Reconnaissance Orbiter, from NASA’s [CGI Moon Kit](https://svs.gsfc.nasa.gov/4720/).
- **Mars**, `mars_colour.webp`: the Viking colour mosaic, from [USGS Astrogeology](https://planetarymaps.usgs.gov/mosaic/Mars_Viking_ClrMosaic_global_925m.tif). Its heights, `mars_slopes.webp` and `mars_height.webp`, were measured by [MOLA on Mars Global Surveyor](https://pds-geosciences.wustl.edu/missions/mgs/megdr.html).
- **Mercury**, `mercury_colour.webp`: MESSENGER’s [enhanced-colour mosaic](https://planetarymaps.usgs.gov/mosaic/Mercury_MESSENGER_MDIS_Basemap_EnhancedColor_Mosaic_Global_665m.tif), and its heights, `mercury_slopes.webp` and `mercury_height.webp`, from its [height map](https://planetarymaps.usgs.gov/mosaic/Mercury_Messenger_USGS_DEM_Global_665m_v2.tif), both by USGS Astrogeology.
- **Jupiter**, `jupiter_clouds.webp`: painted from Cassini’s map [PIA07782](https://photojournal.jpl.nasa.gov/catalog/PIA07782) (NASA/JPL/Space Science Institute). The poles, which that map doesn’t show, are ours.
- **Jupiter’s moons**, `jupiter_moons.jpg`: NASA’s family portrait [PIA01299](https://photojournal.jpl.nasa.gov/catalog/PIA01299).
- **Saturn’s rings**, `saturn_ice.png` and `saturn_ice_through.png`: Cassini’s scans of the lit side, [PIA11142](https://photojournal.jpl.nasa.gov/catalog/PIA11142), and the dark side, [PIA08389](https://photojournal.jpl.nasa.gov/catalog/PIA08389) (NASA/JPL/Space Science Institute).
- **The clouds of Venus, Uranus and Neptune**, `venus_clouds.webp`, `ice_streaks.webp` and `ice_deck.webp`: our own, made for this project.

## Constellation notes

- Constellation meanings and the Summer Triangle. [IAU constellation reference](https://www.iau.org/IAU/Astronomy-FAQs/Constellations.aspx)
- Andromeda Galaxy and the Ring Nebula. [NASA Hubble’s Messier catalog](https://science.nasa.gov/mission/hubble/science/explore-the-night-sky/hubble-messier-catalog/)
- Cassiopeia’s W, Alpha Centauri, Sirius, and the Pleiades. [NASA SVS sky tour](https://svs.gsfc.nasa.gov/4851/)
- The Winter Hexagon, Summer Triangle, and Diamond of Virgo. [NASA Night Sky Network asterism guide](https://science.nasa.gov/solar-system/skywatching/night-sky-network/connecting-the-dots-with-asterisms/)
- The Big and Little Dippers and the Southern Cross. [NASA Polaris guide](https://science.nasa.gov/solar-system/skywatching/what-is-the-north-star-and-how-do-you-find-it/)
- Arcturus and the Sickle of Leo. [JPL June sky map](https://nightsky.jpl.nasa.gov/docs/2024June.pdf)
- Geminid radiant. [NASA December skywatching guide](https://science.nasa.gov/solar-system/skywatching/skywatching-tips/whats-up-december-2026-skywatching-tips-from-nasa/)
- Betelgeuse. [NASA Betelgeuse explainer](https://science.nasa.gov/universe/what-is-betelgeuse-inside-the-strange-volatile-star/)
- Antares. [NASA Night Sky Network Scorpius guide](https://science.nasa.gov/solar-system/skywatching/night-sky-network/july2025-night-sky-notes/)
- The galactic centre. [NASA Sagittarius A* observations](https://www.nasa.gov/missions/ixpe/milky-ways-central-black-hole-woke-up-200-years-ago-nasas-ixpe-finds/)
- Canopus and the Winter Triangle. [PAGASA astronomy guide](https://pubfiles.pagasa.dost.gov.ph/pagasaweb/files/astronomy/03%20Astro%20Diary%20Press%20Release%20March%202026.pdf#page=2) · [NASA asterisms](https://science.nasa.gov/solar-system/skywatching/what-are-asterisms/)

## The constellation cards

These are the sources of `js/atlas/facts.js`. All pages were read in December 2026.

**For all 22**

- Borders, sizes and ranks: the IAU borders that Delporte drew in 1930. [Constellations by area](https://en.wikipedia.org/wiki/IAU_designated_constellations_by_area) · ranks checked against [Ian Ridpath’s Star Tales](http://www.ianridpath.com/startales/contents.html)
- Names of stars and their places: the [IAU Catalog of Star Names](https://www.pas.rochester.edu/~emamajek/WGSN/IAU-CSN.txt). Where our sky already had a label we kept it: Shedar (the IAU writes Schedar), Sadaltager for ζ Aquarii, γ Piscium and γ Cassiopeiae. Ras Elased Australis (ε Leonis) is a traditional name, not one of the IAU’s. Many fainter stars have been given official names in the last few years. We only use names that people know, and never more than nine.
- Distances: the 2007 reduction of Hipparcos ([van Leeuwen](https://arxiv.org/abs/0708.1752), table `hipparcos_newreduction` in the [Gaia archive](https://gea.esac.esa.int/archive/)), compared with Gaia DR3 where it has the star. Gaia is poor for the brightest stars, so Hipparcos wins unless a line below says otherwise. Rounded to 1 light year below 100, to 10 below 1,000, and to 50 or 100 above that.
- When the Sun is in front of each sign: our own sum for 2026, with the Sun from Meeus’s *Astronomical Algorithms* and the borders from [Delporte’s list, VI/49](https://vizier.cfa.harvard.edu/viz-bin/VizieR?-source=VI/49). A span starts on the day the Sun crosses the border (UT) and ends the day before it crosses the next. The day can move by one from year to year. It agrees to a day or two with [this table](https://en.wikipedia.org/wiki/Zodiac#Zodiacal_constellations) and [this one](https://go-astronomy.com/zodiac-constellations.htm). From 30 November to 17 December the Sun is in Ophiuchus, which isn’t a sign.
- Star-sign dates: the commonest ones. Newspapers differ by a day.
- The best month: when the middle of the figure is nearest the meridian at half past nine in the evening.
- Stories: Ian Ridpath’s *Star Tales*, which follows the Greek and Roman writers. The page of each constellation is linked below.

**One by one**

- **Aries**: [story](http://www.ianridpath.com/startales/aries.html).
- **Taurus**: [story](http://www.ianridpath.com/startales/taurus.html). The Hyades star Prima Hyadum is 150 by Gaia DR3 (Hipparcos: 162). [The Pleiades](https://en.wikipedia.org/wiki/Pleiades)
- **Gemini**: [story](http://www.ianridpath.com/startales/gemini.html). Castor by its [orbits](https://arxiv.org/abs/2210.16322). Mebsuta by [Gaia](https://arxiv.org/abs/2012.05220). Mekbuda by [its star cluster](https://arxiv.org/abs/1202.2363) and Hubble (Hipparcos: 1,376, very unsure). [The Geminids](https://en.wikipedia.org/wiki/Geminids)
- **Cancer**: [story](http://www.ianridpath.com/startales/cancer.html). Acubens by Gaia DR3 (178, Hipparcos: 188). [The Beehive](https://en.wikipedia.org/wiki/Beehive_Cluster)
- **Leo**: [story](http://www.ianridpath.com/startales/leo.html).
- **Virgo**: [story](http://www.ianridpath.com/startales/virgo.html). Zaniah by the [newer parallax of 13.26 mas](https://en.wikipedia.org/wiki/Eta_Virginis) (246, Hipparcos: 265).
- **Libra**: [story](http://www.ianridpath.com/startales/libra.html). Brachium is 288 by Hipparcos and about 260 by Gaia. [The green star](https://www.skyatnightmagazine.com/advice/zubeneschamali)
- **Scorpius**: [story](http://www.ianridpath.com/startales/scorpius.html). Shaula by [its orbit](https://arxiv.org/abs/astro-ph/0605311) (365, Hipparcos: 571) and Alniyat by [its orbit](https://arxiv.org/abs/0707.0897) (568, Hipparcos: 697), because close companions upset the satellite. Antares is known to about 100 light years either way.
- **Sagittarius**: [story](http://www.ianridpath.com/startales/sagittarius.html). Polis, Ainalrami and Terebellum are left out: their distances are too unsure or their names too rare.
- **Capricornus**: [story](http://www.ianridpath.com/startales/capricornus.html). Nashira has a hidden companion, and [allowing for it](https://arxiv.org/abs/2611.38185) gives 135 (Hipparcos: 157). [Algedi’s two stars](https://en.wikipedia.org/wiki/Alpha_Capricorni) are 102 and 812 light years away by Gaia DR3.
- **Aquarius**: [story](http://www.ianridpath.com/startales/aquarius.html). Sadalmelik is 524 by Hipparcos and about 660 by Gaia DR3. Pi Aquarii, on the rim of the jar, is 782 by Hipparcos and 1,096 by Gaia DR3.
- **Pisces**: [story](http://www.ianridpath.com/startales/pisces.html). Alrescha by [its orbit](https://arxiv.org/abs/2603.09489). The two stars in the ring are Iota and 19 Piscium (899 by Hipparcos, 798 by Gaia DR3).
- **Orion**: [story](http://www.ianridpath.com/startales/orion.html). Betelgeuse by [its pulse](https://arxiv.org/abs/2006.09837) (548, give or take 90; radio telescopes say about 720). Rigel by Hipparcos (863), backed by [848 from interferometry](https://doi.org/10.1093/mnras/stac1617). The belt belongs to one young group of stars about 1,250 light years away: [Alnilam](https://arxiv.org/abs/2507.02276), [Mintaka](https://arxiv.org/abs/2301.10290) and [Alnitak](https://arxiv.org/abs/1306.0330). Hipparcos gave 1,977 for Alnilam, but with a range from 1,550 to 2,700. Meissa by its Gaia DR3 parallax, 2.59 mas (Hipparcos: 1,098). [The Orion Nebula](https://en.wikipedia.org/wiki/Orion_Nebula)
- **Ursa Major**: [story](http://www.ianridpath.com/startales/ursamajor.html). The five that travel together are Merak, Phecda, Megrez, Alioth and Mizar. Mizar by [its parallax of 39.36 mas](https://en.wikipedia.org/wiki/Mizar).
- **Ursa Minor**: [story](http://www.ianridpath.com/startales/ursaminor.html). Polaris by the Gaia distance of its companion, 446, used in [this study](https://arxiv.org/abs/2407.09641) (Hipparcos: 433).
- **Cassiopeia**: [story](http://www.ianridpath.com/startales/cassiopeia.html). Segin is 412 by Hipparcos and about 466 by its newer parallax.
- **Andromeda**: [story](http://www.ianridpath.com/startales/andromeda.html). [The Andromeda Galaxy](https://en.wikipedia.org/wiki/Andromeda_Galaxy)
- **Pegasus**: [story](http://www.ianridpath.com/startales/pegasus.html). Algenib is 392 by Hipparcos and 469 by Gaia DR3. [Counting stars in the Square](https://www.sciencefocus.com/space/great-square-of-pegasus/)
- **Cygnus**: [story](http://www.ianridpath.com/startales/cygnus.html). Nobody is sure how far Deneb is. Hipparcos says 1,412, [a study of 2026](https://doi.org/10.3390/galaxies14050087) about 2,030, and [its neighbours in the sky](https://en.wikipedia.org/wiki/Deneb) about 2,600. We show 2,000 and give no year for its light. Albireo lies between Hipparcos (434) and Gaia DR3 (about 360 and 400 for its two stars).
- **Lyra**: [story](http://www.ianridpath.com/startales/lyra.html). [The double double](https://en.wikipedia.org/wiki/Epsilon_Lyrae)
- **Canis Major**: [story](http://www.ianridpath.com/startales/canismajor.html). Wezen and Aludra are known only to about a quarter of their distance. Nganurganity is 1,121 by Hipparcos and about 1,300 by Gaia DR3.
- **Crux**: [story](http://www.ianridpath.com/startales/crux.html). Acrux is 322 by Hipparcos, and a [study of 2026](https://arxiv.org/abs/2603.11194) puts it nearer 350. [The Coalsack](https://en.wikipedia.org/wiki/Coalsack_Nebula)
